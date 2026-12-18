BEGIN;

-- Warehouse management 08: integration corrections and permission cutover.

CREATE OR REPLACE FUNCTION public.warehouse_management_assert_can_archive(
    p_warehouse_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_location_id uuid;
BEGIN
    -- Resolve existing warehouse inventory location.

    SELECT il.id
    INTO v_location_id
    FROM public.inventory_locations il
    WHERE il.warehouse_id = p_warehouse_id
      AND il.location_type = 'warehouse';

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Warehouse inventory location is missing'
            USING ERRCODE = '23514';
    END IF;

    -- Prevent archive while machines remain assigned.

    IF EXISTS (
        SELECT 1
        FROM public.machines m
        WHERE m.warehouse_id = p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse while machines are assigned'
            USING ERRCODE = '23514';
    END IF;

    -- Prevent archive while unresolved routes exist.

    IF EXISTS (
        SELECT 1
        FROM public.routes r
        WHERE r.warehouse_id = p_warehouse_id
          AND r.status::text IN ('draft', 'scheduled', 'in_progress')
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse with unresolved routes'
            USING ERRCODE = '23514';
    END IF;

    -- Prevent archive while recurring templates remain active.

    IF EXISTS (
        SELECT 1
        FROM public.route_templates rt
        WHERE rt.warehouse_id = p_warehouse_id
          AND rt.is_active IS TRUE
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse with active route templates'
            USING ERRCODE = '23514';
    END IF;

    -- Prevent archive while employee shifts remain open.

    IF EXISTS (
        SELECT 1
        FROM public.time_entries te
        WHERE te.warehouse_id = p_warehouse_id
          AND te.clock_out_at IS NULL
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse with open employee shifts'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.inventory_reconciliations ir
        WHERE ir.inventory_location_id = v_location_id
          AND ir.status = 'draft'
    ) THEN
        RAISE EXCEPTION 'Cannot archive warehouse with unresolved inventory reconciliations'
            USING ERRCODE = '23514';
    END IF;

    -- Check positive and negative ledger balances per product.

    IF EXISTS (
        SELECT movements.product_id
        FROM (
            SELECT
                im.product_id,
                im.normalized_quantity AS quantity
            FROM public.inventory_movements im
            WHERE im.to_location_id = v_location_id

            UNION ALL

            SELECT
                im.product_id,
                -im.normalized_quantity AS quantity
            FROM public.inventory_movements im
            WHERE im.from_location_id = v_location_id
        ) AS movements
        GROUP BY movements.product_id
        HAVING SUM(movements.quantity) <> 0
    ) THEN
        RAISE EXCEPTION
            'Cannot archive warehouse with nonzero inventory balances'
            USING ERRCODE = '23514';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.warehouse_management_update(
    p_warehouse_id uuid,
    p_name text,
    p_code text,
    p_region text,
    p_address text,
    p_city text,
    p_contact_person text,
    p_contact_phone text,
    p_notes text,
    p_latitude double precision,
    p_longitude double precision,
    p_geofence_radius_meters double precision
)
RETURNS public.warehouses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_previous public.warehouses%ROWTYPE;
    v_updated public.warehouses%ROWTYPE;

    v_previous_metadata jsonb;
    v_updated_metadata jsonb;

    v_previous_geofence jsonb;
    v_updated_geofence jsonb;
BEGIN
    v_previous :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    IF v_previous.status = 'archived' THEN
        RAISE EXCEPTION
            'Restore the warehouse before editing its configuration'
            USING ERRCODE = '23514';
    END IF;

    PERFORM public.warehouse_management_validate_metadata(
        p_name,
        p_code,
        p_region,
        p_latitude,
        p_longitude,
        p_geofence_radius_meters
    );

    -- Validate destination region authorization.

    PERFORM public.warehouse_management_authorize(
        pg_catalog.btrim(p_region)
    );

    -- Only unused warehouses may change region.

    IF v_previous.region IS DISTINCT FROM
       pg_catalog.btrim(p_region) THEN

        PERFORM public.warehouse_management_assert_can_delete(
            p_warehouse_id
        );

    END IF;

    -- Do not remove GPS coordinates from a warehouse
    -- that is still required for operational workflows.

    IF p_latitude IS NULL
       AND (
           EXISTS (
               SELECT 1
               FROM public.routes r
               WHERE r.warehouse_id = p_warehouse_id
                 AND r.status::text IN (
                     'draft',
                     'scheduled',
                     'in_progress'
                 )
           )
           OR EXISTS (
               SELECT 1
               FROM public.route_templates rt
               WHERE rt.warehouse_id = p_warehouse_id
                 AND rt.is_active IS TRUE
           )
           OR EXISTS (
               SELECT 1
               FROM public.time_entries te
               WHERE te.warehouse_id = p_warehouse_id
                 AND te.clock_out_at IS NULL
           )
       ) THEN

        RAISE EXCEPTION
            'GPS configuration is required by existing warehouse operations'
            USING ERRCODE = '23514';

    END IF;

    -- Prepare normalized values.

    v_updated := v_previous;

    v_updated.name := pg_catalog.btrim(p_name);

    v_updated.code :=
        pg_catalog.upper(pg_catalog.btrim(p_code));

    v_updated.region := pg_catalog.btrim(p_region);

    v_updated.address :=
        NULLIF(pg_catalog.btrim(p_address), '');

    v_updated.city :=
        NULLIF(pg_catalog.btrim(p_city), '');

    v_updated.contact_person :=
        NULLIF(pg_catalog.btrim(p_contact_person), '');

    v_updated.contact_phone :=
        NULLIF(pg_catalog.btrim(p_contact_phone), '');

    v_updated.notes :=
        NULLIF(pg_catalog.btrim(p_notes), '');

    v_updated.latitude := p_latitude;
    v_updated.longitude := p_longitude;

    v_updated.geofence_radius_meters :=
        p_geofence_radius_meters;

    -- Avoid unnecessary updates and audit events.

    IF pg_catalog.to_jsonb(v_previous) =
       pg_catalog.to_jsonb(v_updated) THEN

        RETURN v_previous;

    END IF;

    UPDATE public.warehouses
    SET
        name = v_updated.name,
        code = v_updated.code,
        region = v_updated.region,
        address = v_updated.address,
        city = v_updated.city,
        contact_person = v_updated.contact_person,
        contact_phone = v_updated.contact_phone,
        notes = v_updated.notes,
        latitude = v_updated.latitude,
        longitude = v_updated.longitude,
        geofence_radius_meters =
            v_updated.geofence_radius_meters,
        updated_at = pg_catalog.now()
    WHERE id = p_warehouse_id
    RETURNING *
    INTO v_updated;

    -- Separate metadata and geographical snapshots.

    v_previous_metadata :=
        pg_catalog.to_jsonb(v_previous)
        - ARRAY[
            'latitude',
            'longitude',
            'geofence_radius_meters',
            'updated_at'
        ];

    v_updated_metadata :=
        pg_catalog.to_jsonb(v_updated)
        - ARRAY[
            'latitude',
            'longitude',
            'geofence_radius_meters',
            'updated_at'
        ];

    v_previous_geofence :=
        pg_catalog.jsonb_build_object(
            'latitude', v_previous.latitude,
            'longitude', v_previous.longitude,
            'geofence_radius_meters',
                v_previous.geofence_radius_meters
        );

    v_updated_geofence :=
        pg_catalog.jsonb_build_object(
            'latitude', v_updated.latitude,
            'longitude', v_updated.longitude,
            'geofence_radius_meters',
                v_updated.geofence_radius_meters
        );

    IF v_previous_metadata IS DISTINCT FROM
       v_updated_metadata THEN

        PERFORM public.warehouse_management_record_audit(
            v_updated,
            'warehouse_updated',
            v_previous_metadata,
            v_updated_metadata
        );

    END IF;

    IF v_previous_geofence IS DISTINCT FROM
       v_updated_geofence THEN

        PERFORM public.warehouse_management_record_audit(
            v_updated,
            'geofence_updated',
            v_previous_geofence,
            v_updated_geofence
        );

    END IF;

    RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.warehouse_management_archive(
    p_warehouse_id uuid,
    p_reason text,
    p_confirm_physical_stock_empty boolean
)
RETURNS public.warehouses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_previous public.warehouses%ROWTYPE;
    v_updated public.warehouses%ROWTYPE;
BEGIN
    v_previous :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    IF v_previous.status = 'archived' THEN
        RAISE EXCEPTION 'Warehouse is already archived'
            USING ERRCODE = '23514';
    END IF;

    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_reason)) > 500 THEN

        RAISE EXCEPTION 'A valid archive reason is required'
            USING ERRCODE = '23514';

    END IF;

    IF p_confirm_physical_stock_empty IS NOT TRUE THEN
        RAISE EXCEPTION
            'Confirm that the warehouse has no remaining physical stock'
            USING ERRCODE = '23514';
    END IF;

    PERFORM public.warehouse_management_validate_metadata(
        v_previous.name, v_previous.code, v_previous.region,
        v_previous.latitude, v_previous.longitude,
        v_previous.geofence_radius_meters
    );

    PERFORM public.warehouse_management_assert_can_archive(
        p_warehouse_id
    );

    UPDATE public.warehouses
    SET
        status = 'archived',
        updated_at = pg_catalog.now()
    WHERE id = p_warehouse_id
    RETURNING *
    INTO v_updated;

    PERFORM public.warehouse_management_record_audit(
        v_updated,
        'warehouse_archived',
        pg_catalog.jsonb_build_object(
            'status', v_previous.status
        ),
        pg_catalog.jsonb_build_object(
            'status', v_updated.status,
            'physical_stock_empty_confirmed', true
        ),
        p_reason
    );

    RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.warehouse_management_delete(
    p_warehouse_id uuid,
    p_confirmation text,
    p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;
    v_assignment public.warehouse_inventory_products%ROWTYPE;
BEGIN
    IF public.machine_management_is_active_ceo()
       IS NOT TRUE THEN

        RAISE EXCEPTION
            'Only the CEO may permanently delete warehouses'
            USING ERRCODE = '42501';

    END IF;

    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    -- The warehouse lock helper has locked the actor profile FOR SHARE.
    IF NOT EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id = auth.uid() AND u.is_active IS TRUE AND u.role = 'ceo'
    ) THEN
        RAISE EXCEPTION 'Only the CEO may permanently delete warehouses'
            USING ERRCODE = '42501';
    END IF;

    IF v_warehouse.status <> 'archived' THEN
        RAISE EXCEPTION
            'Archive the warehouse before permanent deletion'
            USING ERRCODE = '23514';
    END IF;

    IF p_confirmation IS DISTINCT FROM 'DELETE' THEN
        RAISE EXCEPTION
            'Permanent deletion confirmation is required'
            USING ERRCODE = '23514';
    END IF;

    IF p_reason IS NULL
       OR pg_catalog.btrim(p_reason) = ''
       OR pg_catalog.length(pg_catalog.btrim(p_reason)) > 500 THEN

        RAISE EXCEPTION 'A valid deletion reason is required'
            USING ERRCODE = '23514';

    END IF;

    PERFORM public.warehouse_management_assert_can_delete(
        p_warehouse_id
    );

    -- Remove unused product configuration while
    -- preserving a separate audit event for each assignment.

    FOR v_assignment IN
        SELECT wip.*
        FROM public.warehouse_inventory_products wip
        WHERE wip.warehouse_id = p_warehouse_id
        ORDER BY wip.id
        FOR UPDATE
    LOOP
        PERFORM public.warehouse_management_record_audit(
            v_warehouse,
            'product_removed',
            pg_catalog.to_jsonb(v_assignment),
            NULL,
            p_reason,
            v_assignment.product_id,
            v_assignment.id
        );

        DELETE FROM public.warehouse_inventory_products
        WHERE id = v_assignment.id;
    END LOOP;

    -- Remove the unused inventory location.

    DELETE FROM public.inventory_locations
    WHERE warehouse_id = p_warehouse_id
      AND location_type = 'warehouse';

    -- Preserve final warehouse snapshot.

    PERFORM public.warehouse_management_record_audit(
        v_warehouse,
        'warehouse_deleted',
        pg_catalog.to_jsonb(v_warehouse),
        NULL,
        p_reason
    );

    DELETE FROM public.warehouses
    WHERE id = p_warehouse_id;

    RETURN p_warehouse_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_warehouse_driver_transfer(p_movement_type inventory_movement_type, p_warehouse_id uuid, p_driver_id uuid, p_product_id uuid, p_issue_quantity numeric, p_loose_quantity numeric, p_occurred_at timestamp with time zone DEFAULT now())
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_id uuid := auth.uid();

  v_user_role public.app_role;
  v_user_region text;

  v_warehouse_region text;
  v_driver_region text;

  v_warehouse_location_id uuid;
  v_driver_location_id uuid;

  v_from_location_id uuid;
  v_to_location_id uuid;

  v_base_unit text;
  v_issue_unit text;
  v_units_per_issue_unit numeric;
  v_package_description text;

  v_allows_loose_units boolean;
  v_allows_partial_base_unit boolean;

  v_normalized_quantity numeric;

  v_movement_id uuid;
begin
  ----------------------------------------------------------
  -- Authentication
  ----------------------------------------------------------

  if v_user_id is null then
    raise exception
      'Authentication is required';
  end if;


  -- Lock before reading actor or warehouse region; matches lifecycle lock order.
  if p_warehouse_id is null then
    raise exception 'A warehouse is required';
  end if;
  perform public.warehouse_management_assert_operational(p_warehouse_id);

  ----------------------------------------------------------
  -- Admin authorization
  ----------------------------------------------------------

  select
    role,
    region
  into
    v_user_role,
    v_user_region
  from public.users
  where id = v_user_id
    and is_active = true
  for share;


  if v_user_role is null then
    raise exception
      'The current user profile could not be found';
  end if;


  if v_user_role not in ('ceo', 'manager') then
    raise exception
      'Only administrators may record warehouse inventory transfers';
  end if;


  ----------------------------------------------------------
  -- Movement type
  ----------------------------------------------------------

  if p_movement_type not in (
    'warehouse_issue',
    'warehouse_return'
  ) then
    raise exception
      'INV-12 only supports warehouse_issue and warehouse_return';
  end if;


  ----------------------------------------------------------
  -- Required entities
  ----------------------------------------------------------

  if p_warehouse_id is null then
    raise exception
      'A warehouse is required';
  end if;


  if p_driver_id is null then
    raise exception
      'A driver is required';
  end if;


  if p_product_id is null then
    raise exception
      'A product is required';
  end if;


  if p_occurred_at is null then
    raise exception
      'A transfer timestamp is required';
  end if;


  ----------------------------------------------------------
  -- Warehouse
  ----------------------------------------------------------

  select region
  into v_warehouse_region
  from public.warehouses
  where id = p_warehouse_id;


  if not found then
    raise exception
      'The selected warehouse could not be found';
  end if;


  ----------------------------------------------------------
  -- Driver
  ----------------------------------------------------------

  select region
  into v_driver_region
  from public.users
  where id = p_driver_id
    and role = 'driver'
    and is_active = true
  for share;


  if not found then
    raise exception
      'The selected driver could not be found or is inactive';
  end if;


  ----------------------------------------------------------
  -- Manager region restriction
  ----------------------------------------------------------

  if v_user_role = 'manager' then
    if v_user_region is null or btrim(v_user_region) = '' then
      raise exception 'Manager region is required' using errcode = '42501';
    end if;
    if v_user_region is distinct from v_warehouse_region then
      raise exception
        'Managers may only transfer inventory for warehouses in their region';
    end if;

    if v_user_region is distinct from v_driver_region then
      raise exception
        'Managers may only transfer inventory for drivers in their region';
    end if;
  end if;


  ----------------------------------------------------------
  -- Quantity validation
  ----------------------------------------------------------

  if p_issue_quantity is null
     or p_issue_quantity < 0 then
    raise exception
      'Issue quantity must be zero or greater';
  end if;


  if p_loose_quantity is null
     or p_loose_quantity < 0 then
    raise exception
      'Loose quantity must be zero or greater';
  end if;


  perform public.assert_inventory_quantity_precision(p_issue_quantity, 'Issue quantity');
  perform public.assert_inventory_quantity_precision(p_loose_quantity, 'Loose quantity');

  if trunc(p_issue_quantity) <> p_issue_quantity then
    raise exception
      'Issue quantity must be a whole number';
  end if;


  ----------------------------------------------------------
  -- Product packaging
  ----------------------------------------------------------

  select
    base_unit,
    issue_unit,
    units_per_issue_unit,
    package_description,
    allows_loose_units,
    allows_partial_base_unit
  into
    v_base_unit,
    v_issue_unit,
    v_units_per_issue_unit,
    v_package_description,
    v_allows_loose_units,
    v_allows_partial_base_unit
  from public.inventory_products
  where id = p_product_id
    and is_active = true;


  if not found then
    raise exception
      'The selected inventory product could not be found or is inactive';
  end if;


  if v_base_unit is null
     or length(trim(v_base_unit)) = 0 then
    raise exception
      'The selected product does not have a valid base unit';
  end if;


  if v_issue_unit is null
     or length(trim(v_issue_unit)) = 0 then
    raise exception
      'The selected product does not have a valid issue unit';
  end if;


  if v_units_per_issue_unit is null
     or v_units_per_issue_unit <= 0 then
    raise exception
      'The selected product does not have a valid package conversion';
  end if;


  ----------------------------------------------------------
  -- Loose quantity validation
  ----------------------------------------------------------

  if not v_allows_loose_units
     and p_loose_quantity <> 0 then
    raise exception
      'Loose quantities are not allowed for this product';
  end if;


  if not v_allows_partial_base_unit
     and trunc(p_loose_quantity) <> p_loose_quantity then
    raise exception
      'Partial base-unit quantities are not allowed for this product';
  end if;


  ----------------------------------------------------------
  -- Normalize quantity
  ----------------------------------------------------------

  v_normalized_quantity :=
    (
      p_issue_quantity *
      v_units_per_issue_unit
    )
    +
    p_loose_quantity;


  perform public.assert_inventory_quantity_precision(v_normalized_quantity, 'Normalized transfer quantity');

  if v_normalized_quantity <= 0 then
    raise exception
      'Transfer quantity must be greater than zero';
  end if;


  ----------------------------------------------------------
  -- Inventory locations
  ----------------------------------------------------------

  v_warehouse_location_id :=
    public.get_inventory_location_id(
      'warehouse',
      p_warehouse_id
    );


  v_driver_location_id :=
    public.get_inventory_location_id(
      'driver',
      p_driver_id
    );


  if v_warehouse_location_id is null then
    raise exception
      'The warehouse inventory location could not be found';
  end if;


  if v_driver_location_id is null then
    raise exception
      'The driver inventory location could not be found';
  end if;


  ----------------------------------------------------------
  -- Determine custody direction
  ----------------------------------------------------------

  if p_movement_type = 'warehouse_issue' then

    v_from_location_id :=
      v_warehouse_location_id;

    v_to_location_id :=
      v_driver_location_id;

  else

    v_from_location_id :=
      v_driver_location_id;

    v_to_location_id :=
      v_warehouse_location_id;

  end if;


  ----------------------------------------------------------
  -- Immutable ledger insert
  ----------------------------------------------------------

  insert into public.inventory_movements (
    movement_type,
    product_id,

    from_location_id,
    to_location_id,

    normalized_quantity,
    normalized_unit,

    entered_issue_quantity,
    entered_loose_quantity,

    base_unit_snapshot,
    issue_unit_snapshot,
    units_per_issue_unit_snapshot,
    package_description_snapshot,

    source_visit_id,
    stop_id,
    machine_id,

    recorded_by,
    occurred_at
  )
  values (
    p_movement_type,
    p_product_id,

    v_from_location_id,
    v_to_location_id,

    v_normalized_quantity,
    v_base_unit,

    p_issue_quantity,
    p_loose_quantity,

    v_base_unit,
    v_issue_unit,
    v_units_per_issue_unit,
    v_package_description,

    null,
    null,
    null,

    v_user_id,
    p_occurred_at
  )
  returning id
  into v_movement_id;


  return v_movement_id;
end;
$function$
;

-- Protect warehouse location identity, including against direct CEO writes.
CREATE FUNCTION public.warehouse_management_guard_location_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF OLD.warehouse_id IS NOT NULL OR NEW.warehouse_id IS NOT NULL THEN
        IF NEW IS DISTINCT FROM OLD THEN
            RAISE EXCEPTION 'Warehouse inventory location identity is immutable'
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER warehouse_management_location_identity_guard
BEFORE UPDATE ON public.inventory_locations
FOR EACH ROW EXECUTE FUNCTION public.warehouse_management_guard_location_identity();

-- Deferred check permits the existing transactional warehouse deletion RPC,
-- but rejects deleting a location while its warehouse still exists.
CREATE FUNCTION public.warehouse_management_guard_location_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF OLD.warehouse_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.warehouses WHERE id = OLD.warehouse_id
    ) THEN
        RAISE EXCEPTION 'Cannot delete the inventory location of an existing warehouse'
            USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
END;
$$;
CREATE CONSTRAINT TRIGGER warehouse_management_location_delete_guard
AFTER DELETE ON public.inventory_locations
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.warehouse_management_guard_location_delete();
REVOKE ALL ON FUNCTION public.warehouse_management_guard_location_identity() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.warehouse_management_guard_location_delete() FROM PUBLIC, anon, authenticated, service_role;
REVOKE TRUNCATE ON public.inventory_locations FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON public.warehouses FROM PUBLIC, anon, authenticated, service_role;
DO $$
DECLARE v_columns text;
BEGIN
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum)
    INTO v_columns FROM pg_attribute
    WHERE attrelid = 'public.warehouses'::regclass AND attnum > 0 AND NOT attisdropped;
    EXECUTE format('REVOKE INSERT (%s), UPDATE (%s), REFERENCES (%s) ON public.warehouses FROM PUBLIC, anon, authenticated, service_role', v_columns, v_columns, v_columns);
END;
$$;
GRANT SELECT ON public.warehouses TO authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.warehouse_management_create(
        text, text, text, text, text,
        text, text, text,
        double precision,
        double precision,
        double precision
    ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warehouse_management_update(
        uuid,
        text, text, text, text, text,
        text, text, text,
        double precision,
        double precision,
        double precision
    ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warehouse_management_archive(
        uuid, text, boolean
    ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warehouse_management_restore(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warehouse_management_delete(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warehouse_management_assign_product(
        uuid, uuid, numeric, numeric, integer
    ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warehouse_management_assign_products_batch(
        uuid, uuid[], numeric, numeric
    ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warehouse_management_update_product(
        uuid, uuid, numeric, numeric, integer
    ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warehouse_management_set_product_active(
        uuid, uuid, boolean, text, boolean
    ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.warehouse_management_remove_product(
        uuid, uuid, text, boolean
    ) TO authenticated;

COMMIT;
