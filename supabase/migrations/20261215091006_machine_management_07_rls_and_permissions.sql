-- ============================================================
-- MACHINE-1.7
-- Machine Management: Row Level Security and Permissions
--
-- Objectives:
--   1. Enforce active-user authorization.
--   2. Support independent regional machine ownership.
--   3. Protect assignment and lifecycle history.
--   4. Prevent direct authenticated table mutations.
--   5. Preserve existing operational read access.
--   6. Preserve temporary E2E fixture permissions.
--   7. Keep management RPCs restricted until route
--      eligibility protections are completed.
-- ============================================================

BEGIN;


-- ============================================================
-- SECTION 2
-- Regional ownership of lifecycle history
-- ============================================================

-- Do not infer historical regional ownership from the
-- machine's current region.

DO $migration$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM public.machine_lifecycle_history
    ) THEN

        RAISE EXCEPTION
            'Existing lifecycle records require historical region migration';

    END IF;

END;
$migration$;


ALTER TABLE public.machine_lifecycle_history
    ADD COLUMN region text NOT NULL;


ALTER TABLE public.machine_lifecycle_history
    ADD CONSTRAINT machine_lifecycle_history_region_check
    CHECK (
        pg_catalog.btrim(region) <> ''
    );


CREATE INDEX machine_lifecycle_history_region_idx
    ON public.machine_lifecycle_history (region);


-- ============================================================
-- SECTION 3
-- Record regional ownership in lifecycle events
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

SET search_path = ''

AS $function$

DECLARE

    v_region text;

BEGIN

    -- Ignore operations that do not change status.

    IF p_previous_status
        IS NOT DISTINCT FROM p_new_status THEN

        RETURN;

    END IF;


    -- Require an audit reason.

    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = '' THEN

        RAISE EXCEPTION
            'Machine lifecycle reason is required'
            USING ERRCODE = '23514';

    END IF;


    -- Resolve current machine regional ownership.

    SELECT m.region

    INTO v_region

    FROM public.machines m

    WHERE m.id = p_machine_id

    FOR SHARE;


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Machine not found'
            USING ERRCODE = 'P0002';

    END IF;


    -- Validate regional ownership.

    IF v_region IS NULL
       OR pg_catalog.btrim(v_region) = '' THEN

        RAISE EXCEPTION
            'Machine lifecycle region is required'
            USING ERRCODE = '23514';

    END IF;


    -- Record lifecycle event.

    INSERT INTO public.machine_lifecycle_history (
        machine_id,
        previous_status,
        new_status,
        changed_by,
        reason,
        region,
        changed_at
    )

    VALUES (
        p_machine_id,
        p_previous_status,
        p_new_status,
        p_actor_id,
        pg_catalog.btrim(p_reason),
        v_region,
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

FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- SECTION 4
-- Machine-specific active-user authorization helpers
--
-- Existing shared authorization helpers remain unchanged.
-- ============================================================


-- ------------------------------------------------------------
-- 4.1 Active CEO
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION
    public.machine_management_is_active_ceo()

RETURNS boolean

LANGUAGE sql

STABLE

SECURITY DEFINER

SET search_path = ''

AS $function$

    SELECT EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = (SELECT auth.uid())
          AND u.is_active IS TRUE
          AND u.role = 'ceo'
    );

$function$;


-- ------------------------------------------------------------
-- 4.2 Active Manager with matching regional ownership
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION
    public.machine_management_is_regional_manager(
        p_region text
    )

RETURNS boolean

LANGUAGE sql

STABLE

SECURITY DEFINER

SET search_path = ''

AS $function$

    SELECT EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = (SELECT auth.uid())
          AND u.is_active IS TRUE
          AND u.role = 'manager'
          AND u.region IS NOT NULL
          AND pg_catalog.btrim(u.region) <> ''
          AND p_region IS NOT NULL
          AND u.region = p_region
    );

$function$;


-- ------------------------------------------------------------
-- 4.3 Active field staff
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION
    public.machine_management_is_active_field_staff()

RETURNS boolean

LANGUAGE sql

STABLE

SECURITY DEFINER

SET search_path = ''

AS $function$

    SELECT EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = (SELECT auth.uid())
          AND u.is_active IS TRUE
          AND u.role IN ('driver', 'tech')
    );

$function$;


-- ------------------------------------------------------------
-- 4.4 Restrict helper execution
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
    public.machine_management_is_active_ceo()

FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_is_regional_manager(text)

FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL ON FUNCTION
    public.machine_management_is_active_field_staff()

FROM PUBLIC, anon, authenticated, service_role;


-- Authenticated users require execution privileges because
-- these functions are evaluated by RLS policies.

GRANT EXECUTE ON FUNCTION
    public.machine_management_is_active_ceo()

TO authenticated;


GRANT EXECUTE ON FUNCTION
    public.machine_management_is_regional_manager(text)

TO authenticated;


GRANT EXECUTE ON FUNCTION
    public.machine_management_is_active_field_staff()

TO authenticated;


-- ============================================================
-- SECTION 5
-- Remove legacy machine RLS policies
-- ============================================================

DROP POLICY IF EXISTS
    "CEO and managers can read machines"
ON public.machines;


DROP POLICY IF EXISTS
    "CEO can manage machines"
ON public.machines;


DROP POLICY IF EXISTS
    "Field staff can read machines on assigned stops"
ON public.machines;


DROP POLICY IF EXISTS
    "Managers can manage regional machines"
ON public.machines;


-- Explicitly preserve RLS protection.

ALTER TABLE public.machines
    ENABLE ROW LEVEL SECURITY;


ALTER TABLE public.machine_assignment_history
    ENABLE ROW LEVEL SECURITY;


ALTER TABLE public.machine_lifecycle_history
    ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- SECTION 6
-- Machine SELECT policies
-- ============================================================


-- ------------------------------------------------------------
-- 6.1 CEO: all machines
-- ------------------------------------------------------------

CREATE POLICY
    "Active CEOs can read all machines"

ON public.machines

FOR SELECT

TO authenticated

USING (
    (SELECT public.machine_management_is_active_ceo())
);


-- ------------------------------------------------------------
-- 6.2 Manager: machines belonging to their region
--
-- Regional ownership is determined by machines.region,
-- independently of the current physical location.
-- ------------------------------------------------------------

CREATE POLICY
    "Active managers can read regional machines"

ON public.machines

FOR SELECT

TO authenticated

USING (
    public.machine_management_is_regional_manager(
        region
    )
);


-- ------------------------------------------------------------
-- 6.3 Field staff: machines on assigned stops
--
-- Preserve existing legacy and multi-machine stop visibility.
-- Historical stop visibility remains unchanged.
-- ------------------------------------------------------------

CREATE POLICY
    "Active field staff can read assigned machines"

ON public.machines

FOR SELECT

TO authenticated

USING (

    (SELECT
        public.machine_management_is_active_field_staff()
    )

    AND

    public.current_user_has_machine_stop(id)

);


-- ============================================================
-- SECTION 7
-- Machine assignment history SELECT policies
-- ============================================================


-- ------------------------------------------------------------
-- 7.1 CEO: complete assignment history
-- ------------------------------------------------------------

CREATE POLICY
    "Active CEOs can read all machine assignment history"

ON public.machine_assignment_history

FOR SELECT

TO authenticated

USING (
    (SELECT public.machine_management_is_active_ceo())
);


-- ------------------------------------------------------------
-- 7.2 Manager: historical assignments in their region
--
-- Visibility follows the region stored on the history record,
-- not the machine's current region.
-- ------------------------------------------------------------

CREATE POLICY
    "Active managers can read regional machine assignment history"

ON public.machine_assignment_history

FOR SELECT

TO authenticated

USING (
    public.machine_management_is_regional_manager(
        region
    )
);


-- No assignment history access for field staff.


-- ============================================================
-- SECTION 8
-- Machine lifecycle history SELECT policies
-- ============================================================


-- ------------------------------------------------------------
-- 8.1 CEO: complete lifecycle history
-- ------------------------------------------------------------

CREATE POLICY
    "Active CEOs can read all machine lifecycle history"

ON public.machine_lifecycle_history

FOR SELECT

TO authenticated

USING (
    (SELECT public.machine_management_is_active_ceo())
);


-- ------------------------------------------------------------
-- 8.2 Manager: lifecycle events recorded in their region
-- ------------------------------------------------------------

CREATE POLICY
    "Active managers can read regional machine lifecycle history"

ON public.machine_lifecycle_history

FOR SELECT

TO authenticated

USING (
    public.machine_management_is_regional_manager(
        region
    )
);


-- No lifecycle history access for field staff.


-- ============================================================
-- SECTION 9
-- Revoke existing table-level privileges
--
-- RLS does not protect every table operation.
-- In particular, TRUNCATE is not governed by RLS.
--
-- Remove all existing application privileges and explicitly
-- grant only those required by the application.
-- ============================================================

REVOKE ALL PRIVILEGES

ON TABLE
    public.machines,
    public.machine_assignment_history,
    public.machine_lifecycle_history

FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- SECTION 10
-- Revoke explicit column-level privileges
--
-- Table-level REVOKE does not necessarily remove privileges
-- granted separately on individual columns.
-- ============================================================

DO $migration$

DECLARE

    v_column record;

BEGIN

    FOR v_column IN

        SELECT
            n.nspname AS schema_name,
            c.relname AS table_name,
            a.attname AS column_name

        FROM pg_catalog.pg_attribute a

        JOIN pg_catalog.pg_class c
            ON c.oid = a.attrelid

        JOIN pg_catalog.pg_namespace n
            ON n.oid = c.relnamespace

        WHERE n.nspname = 'public'

          AND c.relname IN (
              'machines',
              'machine_assignment_history',
              'machine_lifecycle_history'
          )

          AND c.relkind = 'r'
          AND a.attnum > 0
          AND NOT a.attisdropped

    LOOP

        EXECUTE pg_catalog.format(

            'REVOKE ALL PRIVILEGES (%I)
             ON TABLE %I.%I
             FROM PUBLIC, anon, authenticated, service_role',

            v_column.column_name,
            v_column.schema_name,
            v_column.table_name

        );

    END LOOP;

END;

$migration$;


-- ============================================================
-- SECTION 11
-- Grant required read permissions
-- ============================================================


-- Authenticated application users:
-- SELECT access remains restricted by RLS.

GRANT SELECT

ON TABLE
    public.machines,
    public.machine_assignment_history,
    public.machine_lifecycle_history

TO authenticated;


-- Trusted server-side operations:
-- Preserve read access for existing admin clients,
-- Edge Functions and test infrastructure.
--
-- service_role bypasses RLS and must never be exposed
-- to the browser or mobile application.

GRANT SELECT

ON TABLE
    public.machines,
    public.machine_assignment_history,
    public.machine_lifecycle_history

TO service_role;


-- Preserve execution of the existing assigned-stop helper
-- required by the field staff SELECT policy.

GRANT EXECUTE ON FUNCTION
    public.current_user_has_machine_stop(uuid)

TO authenticated;


-- ============================================================
-- SECTION 12
-- Temporary E2E fixture compatibility
--
-- Existing multiMachineSeed.ts uses the service role
-- to insert and delete temporary machine fixtures.
--
-- Preserve only the required mutation privileges.
--
-- TODO:
-- Refactor E2E fixture registration and cleanup to use
-- an audited, development-only fixture workflow.
-- Remove these privileges after that refactor.
-- ============================================================

GRANT INSERT, DELETE

ON TABLE public.machines

TO service_role;


-- Do not grant UPDATE or TRUNCATE.
-- Do not grant direct history mutation privileges.
-- Do not grant these fixture privileges to authenticated.


-- ============================================================
-- SECTION 13
-- Restrict internal management function execution
-- ============================================================


-- Authorization helper.

REVOKE ALL ON FUNCTION
    public.machine_management_authorize(text)

FROM PUBLIC, anon, authenticated, service_role;


-- Destination region resolution.

REVOKE ALL ON FUNCTION
    public.machine_management_resolve_region(
        uuid,
        uuid
    )

FROM PUBLIC, anon, authenticated, service_role;


-- Machine locking and authorization.

REVOKE ALL ON FUNCTION
    public.machine_management_lock_machine(uuid)

FROM PUBLIC, anon, authenticated, service_role;


-- Assignment history synchronization.

REVOKE ALL ON FUNCTION
    public.machine_management_sync_assignment(
        uuid,
        uuid,
        text
    )

FROM PUBLIC, anon, authenticated, service_role;


-- Lifecycle history recording.

REVOKE ALL ON FUNCTION
    public.machine_management_record_lifecycle(
        uuid,
        public.machine_status,
        public.machine_status,
        uuid,
        text
    )

FROM PUBLIC, anon, authenticated, service_role;


-- Recurring route dependency validation.

REVOKE ALL ON FUNCTION
    public.machine_management_assert_no_recurring_dependencies(
        uuid
    )

FROM PUBLIC, anon, authenticated, service_role;


-- Destination validation trigger function.

REVOKE ALL ON FUNCTION
    public.machine_management_validate_destination()

FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- SECTION 14
-- Preserve management RPC execution restrictions
--
-- Management RPCs must remain inaccessible to application
-- users until MACHINE-1.8 route eligibility protections
-- have been implemented and verified.
--
-- The seven RPCs will be granted to authenticated in a
-- subsequent migration.
-- ============================================================


-- Register machine.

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


-- Update machine metadata.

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


-- Transfer machine.

REVOKE ALL ON FUNCTION
    public.machine_management_transfer(
        uuid,
        uuid,
        uuid,
        text
    )

FROM PUBLIC, anon, authenticated, service_role;


-- Change machine status.

REVOKE ALL ON FUNCTION
    public.machine_management_set_status(
        uuid,
        public.machine_status,
        text
    )

FROM PUBLIC, anon, authenticated, service_role;


-- Archive machine.

REVOKE ALL ON FUNCTION
    public.machine_management_archive(
        uuid,
        text
    )

FROM PUBLIC, anon, authenticated, service_role;


-- Restore archived machine.

REVOKE ALL ON FUNCTION
    public.machine_management_restore(
        uuid,
        public.machine_status,
        text
    )

FROM PUBLIC, anon, authenticated, service_role;


-- Permanently delete unused machine registration.

REVOKE ALL ON FUNCTION
    public.machine_management_delete(uuid)

FROM PUBLIC, anon, authenticated, service_role;


-- ============================================================
-- SECTION 15
-- Commit transaction
-- ============================================================

COMMIT;