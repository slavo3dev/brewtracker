-- Warehouse stock 07: serialize warehouse ledger writes.
-- Keep the migration 04 rollout guard until migration 08.
CREATE FUNCTION public.warehouse_stock_lock_writer(p_warehouse_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'Warehouse stock writes require READ COMMITTED isolation' USING ERRCODE = '25001';
    END IF;
    PERFORM 1 FROM public.warehouses WHERE id = p_warehouse_id FOR UPDATE NOWAIT;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Warehouse not found' USING ERRCODE = '23503';
    END IF;
EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'Warehouse stock is being updated. Please retry shortly.' USING ERRCODE = '55P03';
END;
$$;
REVOKE ALL ON FUNCTION public.warehouse_stock_lock_writer(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.warehouse_management_guard_inventory_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_location record;
    v_initialized_at timestamptz;
    v_balance numeric;
BEGIN
    FOR v_location IN
        SELECT il.id, il.warehouse_id FROM public.inventory_locations il
        WHERE il.id IN (NEW.from_location_id, NEW.to_location_id)
          AND il.warehouse_id IS NOT NULL
        ORDER BY il.warehouse_id, il.id
    LOOP
        PERFORM public.warehouse_stock_lock_writer(v_location.warehouse_id);
        PERFORM public.warehouse_management_assert_operational(v_location.warehouse_id);
        SELECT confirmed_at INTO v_initialized_at
        FROM public.warehouse_stock_initializations
        WHERE warehouse_id = v_location.warehouse_id;

        IF NOT FOUND THEN
            IF NEW.movement_type IN ('supplier_receipt', 'warehouse_opening_adjustment') THEN
                RAISE EXCEPTION 'Warehouse stock initialization is required' USING ERRCODE = '23514';
            END IF;
            CONTINUE;
        END IF;

        IF NEW.occurred_at IS NULL OR NOT isfinite(NEW.occurred_at)
           OR NEW.occurred_at < v_initialized_at OR NEW.occurred_at > clock_timestamp() THEN
            RAISE EXCEPTION 'Warehouse movement timestamp must be between initialization and the current time' USING ERRCODE = '23514';
        END IF;

        IF NEW.from_location_id = v_location.id THEN
            v_balance := public.warehouse_stock_get_product_balance(v_location.warehouse_id, NEW.product_id);
            IF COALESCE(v_balance, 0) < NEW.normalized_quantity THEN
                RAISE EXCEPTION 'Insufficient warehouse stock: available %, requested %', COALESCE(v_balance, 0), NEW.normalized_quantity USING ERRCODE = '23514';
            END IF;
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.warehouse_management_guard_inventory_movement() FROM PUBLIC, anon, authenticated, service_role;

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
  perform public.warehouse_stock_lock_writer(p_warehouse_id);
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

  if p_movement_type is null or p_movement_type not in (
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
    and is_active = true
  for share;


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

  if v_allows_partial_base_unit is not true and trunc(v_normalized_quantity) <> v_normalized_quantity then
    raise exception 'Transfer requires whole base units' using errcode = '23514';
  end if;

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
$function$;

CREATE OR REPLACE FUNCTION public.warehouse_stock_initialize(p_warehouse_id uuid, p_idempotency_key uuid, p_snapshot_token text, p_items jsonb, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;

    v_existing
        public.warehouse_stock_initializations%ROWTYPE;

    v_product public.inventory_products%ROWTYPE;

    v_initialization_id uuid;
    v_actor_id uuid;
    v_location_id uuid;
    v_movement_id uuid;

    v_snapshot jsonb;
    v_item jsonb;

    v_product_id uuid;
    v_counted_quantity numeric;
    v_previous_balance numeric;
    v_adjustment numeric;

    v_notes text;
    v_confirmed_at timestamptz;

    v_expected_count integer;
    v_submitted_count integer;

    v_canonical_items jsonb;
    v_existing_items jsonb;
BEGIN
    -- ========================================================
    -- Required input validation
    -- ========================================================

    IF p_warehouse_id IS NULL
       OR p_idempotency_key IS NULL
       OR p_snapshot_token IS NULL
       OR btrim(p_snapshot_token) = ''
    THEN
        RAISE EXCEPTION
            'Warehouse, idempotency key and snapshot are required'
            USING ERRCODE = '22023';
    END IF;

    IF p_items IS NULL
       OR jsonb_typeof(p_items) <> 'array'
    THEN
        RAISE EXCEPTION
            'Initialization items must be an array'
            USING ERRCODE = '22023';
    END IF;

    v_submitted_count := jsonb_array_length(p_items);

    IF v_submitted_count = 0 THEN
        RAISE EXCEPTION
            'At least one accountable product is required'
            USING ERRCODE = '22023';
    END IF;

    v_notes := NULLIF(btrim(p_notes), '');

    IF length(v_notes) > 2000 THEN
        RAISE EXCEPTION
            'Notes cannot exceed 2000 characters'
            USING ERRCODE = '22023';
    END IF;

    -- ========================================================
    -- Lock warehouse and authorize current employee
    -- ========================================================

    PERFORM public.warehouse_stock_lock_writer(p_warehouse_id);

    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    v_actor_id := auth.uid();

    -- ========================================================
    -- Validate submitted item structure
    -- ========================================================

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_items)
    LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(v_item->'product_id')
                IS DISTINCT FROM 'string'
           OR jsonb_typeof(v_item->'counted_quantity')
                IS DISTINCT FROM 'number'
        THEN
            RAISE EXCEPTION
                'Every item requires a product and numeric physical count'
                USING ERRCODE = '22023';
        END IF;

        v_product_id :=
            (v_item->>'product_id')::uuid;

        v_counted_quantity :=
            (v_item->>'counted_quantity')::numeric;

        IF v_counted_quantity < 0 THEN
            RAISE EXCEPTION
                'Physical stock cannot be negative'
                USING ERRCODE = '23514';
        END IF;

        PERFORM public.assert_inventory_quantity_precision(
            v_counted_quantity,
            'Physical stock quantity'
        );
    END LOOP;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_items) item
        GROUP BY (item->>'product_id')::uuid
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate products are not allowed'
            USING ERRCODE = '22023';
    END IF;

    -- Normalize item ordering and numeric representation.

    SELECT jsonb_agg(
        jsonb_build_object(
            'product_id', (item->>'product_id')::uuid,
            'counted_quantity',
                (item->>'counted_quantity')::numeric
        )
        ORDER BY (item->>'product_id')::uuid
    )
    INTO v_canonical_items
    FROM jsonb_array_elements(p_items) item;

    -- ========================================================
    -- Idempotent retry
    -- ========================================================

    SELECT i.*
    INTO v_existing
    FROM public.warehouse_stock_initializations i
    WHERE i.idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_existing.warehouse_id <> p_warehouse_id
           OR v_existing.confirmed_by <> v_actor_id
           OR v_existing.notes IS DISTINCT FROM v_notes
        THEN
            RAISE EXCEPTION
                'Initialization request conflicts with an existing request'
                USING ERRCODE = '23505';
        END IF;

        SELECT jsonb_agg(
            jsonb_build_object(
                'product_id', i.product_id,
                'counted_quantity', i.counted_quantity
            )
            ORDER BY i.product_id
        )
        INTO v_existing_items
        FROM public.warehouse_stock_initialization_items i
        WHERE i.initialization_id = v_existing.id;

        IF v_existing_items IS DISTINCT FROM v_canonical_items THEN
            RAISE EXCEPTION
                'Initialization retry contains different quantities'
                USING ERRCODE = '23505';
        END IF;

        RETURN v_existing.id;
    END IF;

    -- ========================================================
    -- Validate warehouse lifecycle
    -- ========================================================

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Only active warehouses can be initialized'
            USING ERRCODE = '23514';
    END IF;

    IF public.warehouse_stock_is_initialized(
        p_warehouse_id
    ) THEN
        RAISE EXCEPTION
            'Warehouse stock is already initialized'
            USING ERRCODE = '23514';
    END IF;

    v_location_id :=
        public.warehouse_stock_get_location_id(
            p_warehouse_id
        );

    IF EXISTS (
        SELECT 1 FROM public.inventory_movements im
        WHERE (im.from_location_id = v_location_id OR im.to_location_id = v_location_id)
          AND (NOT isfinite(im.occurred_at) OR im.occurred_at > clock_timestamp())
    ) THEN
        RAISE EXCEPTION 'Future-dated legacy movements must be resolved before initialization' USING ERRCODE = '23514';
    END IF;

    -- ========================================================
    -- Lock accountable product packaging
    -- ========================================================

    PERFORM ip.id
    FROM public.inventory_products ip
    JOIN public.warehouse_stock_get_balances(
        p_warehouse_id
    ) b
        ON b.product_id = ip.id
    ORDER BY ip.id
    FOR SHARE OF ip;

    -- ========================================================
    -- Reject stale initialization previews
    -- ========================================================

    v_snapshot :=
        public.warehouse_stock_initialization_snapshot(
            p_warehouse_id
        );

    IF md5(v_snapshot::text)
        IS DISTINCT FROM p_snapshot_token
    THEN
        RAISE EXCEPTION
            'Warehouse stock or product configuration changed. Refresh the opening count.'
            USING ERRCODE = '40001';
    END IF;

    v_expected_count :=
        jsonb_array_length(v_snapshot->'products');

    IF v_submitted_count <> v_expected_count THEN
        RAISE EXCEPTION
            'Every accountable warehouse product must be counted'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_items) item
        WHERE NOT EXISTS (
            SELECT 1
            FROM public.warehouse_stock_get_balances(
                p_warehouse_id
            ) b
            WHERE b.product_id =
                (item->>'product_id')::uuid
        )
    ) THEN
        RAISE EXCEPTION
            'Initialization contains an unexpected product'
            USING ERRCODE = '23514';
    END IF;

    -- ========================================================
    -- Create initialization header
    -- ========================================================

    v_confirmed_at := clock_timestamp();

    INSERT INTO public.warehouse_stock_initializations (
        warehouse_id,
        idempotency_key,
        confirmed_by,
        confirmed_at,
        notes
    )
    VALUES (
        p_warehouse_id,
        p_idempotency_key,
        v_actor_id,
        v_confirmed_at,
        v_notes
    )
    RETURNING id INTO v_initialization_id;

    -- ========================================================
    -- Process each physical count
    -- ========================================================

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_items)
        ORDER BY (value->>'product_id')::uuid
    LOOP
        v_product_id :=
            (v_item->>'product_id')::uuid;

        v_counted_quantity :=
            (v_item->>'counted_quantity')::numeric;

        SELECT ip.*
        INTO STRICT v_product
        FROM public.inventory_products ip
        WHERE ip.id = v_product_id;

        -- Physical counts use base units, not issue packages.

        IF v_product.allows_partial_base_unit IS NOT TRUE
           AND trunc(v_counted_quantity) <> v_counted_quantity
        THEN
            RAISE EXCEPTION
                'Product % requires a whole-number physical count',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        v_previous_balance :=
            public.warehouse_stock_get_product_balance(
                p_warehouse_id,
                v_product_id
            );

        v_adjustment :=
            v_counted_quantity - v_previous_balance;

        v_movement_id := NULL;

        -- ====================================================
        -- Create opening adjustment when required
        -- ====================================================

        IF v_adjustment <> 0 THEN

            PERFORM public.assert_inventory_quantity_precision(
                abs(v_adjustment),
                'Opening adjustment quantity'
            );

            INSERT INTO public.inventory_movements (
                movement_type,
                product_id,
                from_location_id,
                to_location_id,
                entered_issue_quantity,
                entered_loose_quantity,
                normalized_quantity,
                normalized_unit,
                base_unit_snapshot,
                issue_unit_snapshot,
                units_per_issue_unit_snapshot,
                package_description_snapshot,
                recorded_by,
                occurred_at
            )
            VALUES (
                'warehouse_opening_adjustment',
                v_product_id,

                CASE
                    WHEN v_adjustment < 0
                    THEN v_location_id
                    ELSE NULL
                END,

                CASE
                    WHEN v_adjustment > 0
                    THEN v_location_id
                    ELSE NULL
                END,

                0,
                abs(v_adjustment),
                abs(v_adjustment),
                v_product.base_unit,
                v_product.base_unit,
                v_product.issue_unit,
                v_product.units_per_issue_unit,
                v_product.package_description,
                v_actor_id,
                v_confirmed_at
            )
            RETURNING id INTO v_movement_id;

        END IF;

        -- ====================================================
        -- Preserve the confirmed physical count
        -- ====================================================

        INSERT INTO
            public.warehouse_stock_initialization_items (
                initialization_id,
                product_id,
                previous_balance,
                counted_quantity,
                base_unit_snapshot,
                movement_id
            )
        VALUES (
            v_initialization_id,
            v_product_id,
            v_previous_balance,
            v_counted_quantity,
            v_product.base_unit,
            v_movement_id
        );

    END LOOP;

    RETURN v_initialization_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.warehouse_stock_record_supplier_receipt(p_warehouse_id uuid, p_idempotency_key uuid, p_supplier_name text, p_received_at timestamp with time zone, p_items jsonb, p_delivery_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_warehouse public.warehouses%ROWTYPE;

    v_existing
        public.warehouse_supplier_receipts%ROWTYPE;

    v_product public.inventory_products%ROWTYPE;

    v_actor_id uuid;
    v_location_id uuid;
    v_receipt_id uuid;
    v_movement_id uuid;

    v_initialized_at timestamptz;

    v_supplier_name text;
    v_delivery_reference text;
    v_notes text;

    v_item jsonb;
    v_product_id uuid;

    v_issue_quantity numeric;
    v_loose_quantity numeric;
    v_normalized_quantity numeric;

    v_canonical_items jsonb;
    v_existing_items jsonb;

BEGIN

    -- ========================================================
    -- 1. Required input validation
    -- ========================================================

    IF p_warehouse_id IS NULL
       OR p_idempotency_key IS NULL
    THEN
        RAISE EXCEPTION
            'Warehouse and idempotency key are required'
            USING ERRCODE = '22023';
    END IF;

    v_supplier_name :=
        NULLIF(btrim(p_supplier_name), '');

    v_delivery_reference :=
        NULLIF(btrim(p_delivery_reference), '');

    v_notes :=
        NULLIF(btrim(p_notes), '');

    IF v_supplier_name IS NULL
       OR length(v_supplier_name) > 200
    THEN
        RAISE EXCEPTION
            'Supplier name is required and cannot exceed 200 characters'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_delivery_reference) > 200 THEN
        RAISE EXCEPTION
            'Delivery reference cannot exceed 200 characters'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_notes) > 2000 THEN
        RAISE EXCEPTION
            'Notes cannot exceed 2000 characters'
            USING ERRCODE = '22023';
    END IF;

    IF p_received_at IS NULL
       OR NOT isfinite(p_received_at)
       OR p_received_at > now()
    THEN
        RAISE EXCEPTION
            'Receipt timestamp must be valid and cannot be in the future'
            USING ERRCODE = '22023';
    END IF;

    IF p_items IS NULL
       OR jsonb_typeof(p_items) <> 'array'
    THEN
        RAISE EXCEPTION
            'Supplier receipt items must be an array'
            USING ERRCODE = '22023';
    END IF;

    IF jsonb_array_length(p_items) = 0
       OR jsonb_array_length(p_items) > 200
    THEN
        RAISE EXCEPTION
            'Supplier receipt must contain between 1 and 200 products'
            USING ERRCODE = '22023';
    END IF;

    -- ========================================================
    -- 2. Lock warehouse and authorize current employee
    -- ========================================================

    PERFORM public.warehouse_stock_lock_writer(p_warehouse_id);

    v_warehouse :=
        public.warehouse_management_lock_warehouse(
            p_warehouse_id
        );

    v_actor_id := auth.uid();

    -- ========================================================
    -- 3. Validate submitted item structure
    -- ========================================================

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_items)
    LOOP

        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(v_item->'product_id')
                IS DISTINCT FROM 'string'
           OR jsonb_typeof(v_item->'issue_quantity')
                IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_item->'loose_quantity')
                IS DISTINCT FROM 'number'
        THEN
            RAISE EXCEPTION
                'Every receipt item requires a product, issue quantity and loose quantity'
                USING ERRCODE = '22023';
        END IF;

        v_product_id :=
            (v_item->>'product_id')::uuid;

        v_issue_quantity :=
            (v_item->>'issue_quantity')::numeric;

        v_loose_quantity :=
            (v_item->>'loose_quantity')::numeric;

        IF v_issue_quantity < 0
           OR v_loose_quantity < 0
        THEN
            RAISE EXCEPTION
                'Receipt quantities cannot be negative'
                USING ERRCODE = '23514';
        END IF;

        PERFORM public.assert_inventory_quantity_precision(
            v_issue_quantity,
            'Issue quantity'
        );

        PERFORM public.assert_inventory_quantity_precision(
            v_loose_quantity,
            'Loose quantity'
        );

        IF trunc(v_issue_quantity) <> v_issue_quantity THEN
            RAISE EXCEPTION
                'Issue quantity must be a whole number'
                USING ERRCODE = '23514';
        END IF;

        IF v_issue_quantity = 0
           AND v_loose_quantity = 0
        THEN
            RAISE EXCEPTION
                'Each receipt item must have a positive quantity'
                USING ERRCODE = '23514';
        END IF;

    END LOOP;

    -- Reject duplicate products.

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_items) item
        GROUP BY (item->>'product_id')::uuid
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate products are not allowed in a supplier receipt'
            USING ERRCODE = '22023';
    END IF;

    -- Normalize item ordering for idempotent comparison.

    SELECT jsonb_agg(
        jsonb_build_object(
            'product_id',
                (item->>'product_id')::uuid,

            'issue_quantity',
                (item->>'issue_quantity')::numeric,

            'loose_quantity',
                (item->>'loose_quantity')::numeric
        )
        ORDER BY (item->>'product_id')::uuid
    )
    INTO v_canonical_items
    FROM jsonb_array_elements(p_items) item;

    -- ========================================================
    -- 4. Idempotent retry
    -- ========================================================

    SELECT r.*
    INTO v_existing
    FROM public.warehouse_supplier_receipts r
    WHERE r.idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_existing.warehouse_id <> p_warehouse_id
           OR v_existing.recorded_by <> v_actor_id
           OR v_existing.supplier_name
                IS DISTINCT FROM v_supplier_name
           OR v_existing.delivery_reference
                IS DISTINCT FROM v_delivery_reference
           OR v_existing.received_at
                IS DISTINCT FROM p_received_at
           OR v_existing.notes
                IS DISTINCT FROM v_notes
        THEN
            RAISE EXCEPTION
                'Supplier receipt request conflicts with an existing request'
                USING ERRCODE = '23505';
        END IF;

        SELECT jsonb_agg(
            jsonb_build_object(
                'product_id', i.product_id,

                'issue_quantity',
                    i.entered_issue_quantity,

                'loose_quantity',
                    i.entered_loose_quantity
            )
            ORDER BY i.product_id
        )
        INTO v_existing_items
        FROM public.warehouse_supplier_receipt_items i
        WHERE i.receipt_id = v_existing.id;

        IF v_existing_items
            IS DISTINCT FROM v_canonical_items
        THEN
            RAISE EXCEPTION
                'Supplier receipt retry contains different products or quantities'
                USING ERRCODE = '23505';
        END IF;

        RETURN v_existing.id;

    END IF;

    -- ========================================================
    -- 5. Warehouse lifecycle and initialization validation
    -- ========================================================

    IF v_warehouse.status <> 'active' THEN
        RAISE EXCEPTION
            'Supplier receipts require an active warehouse'
            USING ERRCODE = '23514';
    END IF;

    SELECT i.confirmed_at
    INTO v_initialized_at
    FROM public.warehouse_stock_initializations i
    WHERE i.warehouse_id = p_warehouse_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Warehouse stock must be initialized before recording supplier receipts'
            USING ERRCODE = '23514';
    END IF;

    IF p_received_at < v_initialized_at THEN
        RAISE EXCEPTION
            'Supplier receipt cannot be dated before warehouse stock initialization'
            USING ERRCODE = '23514';
    END IF;

    v_location_id :=
        public.warehouse_stock_get_location_id(
            p_warehouse_id
        );

    -- ========================================================
    -- 6. Lock product packaging in deterministic order
    -- ========================================================

    PERFORM ip.id
    FROM public.inventory_products ip
    WHERE ip.id IN (
        SELECT (item->>'product_id')::uuid
        FROM jsonb_array_elements(p_items) item
    )
    ORDER BY ip.id
    FOR SHARE OF ip;

    -- ========================================================
    -- 7. Create supplier receipt header
    -- ========================================================

    INSERT INTO public.warehouse_supplier_receipts (
        warehouse_id,
        idempotency_key,
        supplier_name,
        delivery_reference,
        received_at,
        recorded_by,
        notes
    )
    VALUES (
        p_warehouse_id,
        p_idempotency_key,
        v_supplier_name,
        v_delivery_reference,
        p_received_at,
        v_actor_id,
        v_notes
    )
    RETURNING id INTO v_receipt_id;

    -- ========================================================
    -- 8. Process each received product
    -- ========================================================

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_items)
        ORDER BY (value->>'product_id')::uuid
    LOOP

        v_product_id :=
            (v_item->>'product_id')::uuid;

        v_issue_quantity :=
            (v_item->>'issue_quantity')::numeric;

        v_loose_quantity :=
            (v_item->>'loose_quantity')::numeric;

        -- ====================================================
        -- Validate active catalog product
        -- ====================================================

        SELECT ip.*
        INTO v_product
        FROM public.inventory_products ip
        WHERE ip.id = v_product_id
          AND ip.is_active = true;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Inventory product % does not exist or is inactive',
                v_product_id
                USING ERRCODE = '23514';
        END IF;

        -- ====================================================
        -- Validate active warehouse product assignment
        -- ====================================================

        IF NOT EXISTS (
            SELECT 1
            FROM public.warehouse_inventory_products wip
            WHERE wip.warehouse_id = p_warehouse_id
              AND wip.product_id = v_product_id
              AND wip.is_active = true
        ) THEN
            RAISE EXCEPTION
                'Product % is not actively assigned to this warehouse',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        -- ====================================================
        -- Validate product packaging
        -- ====================================================

        IF v_product.base_unit IS NULL
           OR btrim(v_product.base_unit) = ''
           OR v_product.issue_unit IS NULL
           OR btrim(v_product.issue_unit) = ''
           OR v_product.units_per_issue_unit IS NULL
           OR v_product.units_per_issue_unit <= 0
           OR v_product.units_per_issue_unit >=
                'Infinity'::numeric
        THEN
            RAISE EXCEPTION
                'Product % has invalid packaging configuration',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        IF v_product.allows_loose_units IS NOT TRUE
           AND v_loose_quantity <> 0
        THEN
            RAISE EXCEPTION
                'Loose quantities are not allowed for product %',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        IF v_product.allows_partial_base_unit IS NOT TRUE
           AND trunc(v_loose_quantity) <> v_loose_quantity
        THEN
            RAISE EXCEPTION
                'Partial base-unit quantities are not allowed for product %',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        -- ====================================================
        -- Normalize quantity
        -- ====================================================

        v_normalized_quantity :=
            v_issue_quantity
            * v_product.units_per_issue_unit
            + v_loose_quantity;

        PERFORM public.assert_inventory_quantity_precision(
            v_normalized_quantity,
            'Normalized receipt quantity'
        );

        IF v_normalized_quantity <= 0 THEN
            RAISE EXCEPTION
                'Received quantity must be greater than zero'
                USING ERRCODE = '23514';
        END IF;

        IF v_product.allows_partial_base_unit IS NOT TRUE
           AND trunc(v_normalized_quantity)
                <> v_normalized_quantity
        THEN
            RAISE EXCEPTION
                'Product % requires a whole-number base-unit quantity',
                v_product.name
                USING ERRCODE = '23514';
        END IF;

        -- ====================================================
        -- Create incoming inventory movement
        -- ====================================================

        INSERT INTO public.inventory_movements (
            movement_type,
            product_id,
            from_location_id,
            to_location_id,
            entered_issue_quantity,
            entered_loose_quantity,
            normalized_quantity,
            normalized_unit,
            base_unit_snapshot,
            issue_unit_snapshot,
            units_per_issue_unit_snapshot,
            package_description_snapshot,
            recorded_by,
            occurred_at
        )
        VALUES (
            'supplier_receipt',
            v_product_id,
            NULL,
            v_location_id,
            v_issue_quantity,
            v_loose_quantity,
            v_normalized_quantity,
            v_product.base_unit,
            v_product.base_unit,
            v_product.issue_unit,
            v_product.units_per_issue_unit,
            v_product.package_description,
            v_actor_id,
            p_received_at
        )
        RETURNING id INTO v_movement_id;

        -- ====================================================
        -- Create immutable supplier receipt item
        -- ====================================================

        INSERT INTO public.warehouse_supplier_receipt_items (
            receipt_id,
            product_id,
            entered_issue_quantity,
            entered_loose_quantity,
            units_per_issue_unit_snapshot,
            base_unit_snapshot,
            issue_unit_snapshot,
            package_description_snapshot,
            movement_id
        )
        VALUES (
            v_receipt_id,
            v_product_id,
            v_issue_quantity,
            v_loose_quantity,
            v_product.units_per_issue_unit,
            v_product.base_unit,
            v_product.issue_unit,
            v_product.package_description,
            v_movement_id
        );

    END LOOP;

    RETURN v_receipt_id;

END;
$function$;

-- Existing application writers are SECURITY DEFINER RPCs.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.inventory_movements FROM PUBLIC, anon, authenticated, service_role;
DO $$
DECLARE v_columns text;
BEGIN
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO v_columns
    FROM pg_attribute WHERE attrelid = 'public.inventory_movements'::regclass AND attnum > 0 AND NOT attisdropped;
    EXECUTE format('REVOKE INSERT (%s), UPDATE (%s) ON public.inventory_movements FROM PUBLIC, anon, authenticated, service_role', v_columns, v_columns);
END;
$$;
