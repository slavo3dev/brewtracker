-- Warehouse reconciliation 03: movement paths and operational guards.

CREATE OR REPLACE FUNCTION
    public.validate_inventory_movement_path()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    source_type public.inventory_location_type;
    destination_type public.inventory_location_type;
BEGIN
    -- Preserve existing restrictions.

    IF NEW.movement_type = 'adjustment' THEN
        RAISE EXCEPTION
            'Inventory adjustments must use the dedicated reconciliation workflow.';
    END IF;

    IF NEW.movement_type = 'machine_refill' THEN
        RAISE EXCEPTION
            'Machine refill inventory movements are no longer supported.';
    END IF;

    -- Resolve source location when present.

    IF NEW.from_location_id IS NOT NULL THEN
        SELECT location_type
        INTO source_type
        FROM public.inventory_locations
        WHERE id = NEW.from_location_id;

        IF source_type IS NULL THEN
            RAISE EXCEPTION
                'Inventory movement contains an invalid source location.';
        END IF;
    END IF;

    -- Resolve destination location when present.

    IF NEW.to_location_id IS NOT NULL THEN
        SELECT location_type
        INTO destination_type
        FROM public.inventory_locations
        WHERE id = NEW.to_location_id;

        IF destination_type IS NULL THEN
            RAISE EXCEPTION
                'Inventory movement contains an invalid destination location.';
        END IF;
    END IF;

    -- Supplier receipt:
    -- External supplier -> warehouse.

    IF NEW.movement_type = 'supplier_receipt' THEN

        IF NEW.from_location_id IS NOT NULL
           OR destination_type IS DISTINCT FROM
                'warehouse'::public.inventory_location_type
        THEN
            RAISE EXCEPTION
                'supplier_receipt must move inventory from an external source to a warehouse.';
        END IF;

    -- Opening stock adjustment:
    -- External -> warehouse, or warehouse -> external.

    ELSIF NEW.movement_type =
        'warehouse_opening_adjustment'
    THEN

        IF NOT (
            (
                NEW.from_location_id IS NULL
                AND destination_type IS NOT DISTINCT FROM
                    'warehouse'::public.inventory_location_type
            )
            OR
            (
                NEW.to_location_id IS NULL
                AND source_type IS NOT DISTINCT FROM
                    'warehouse'::public.inventory_location_type
            )
        ) THEN
            RAISE EXCEPTION
                'warehouse_opening_adjustment must have exactly one warehouse location.';
        END IF;

    -- Reconciliation and manual adjustments: exactly one warehouse endpoint.
    ELSIF NEW.movement_type IN (
        'warehouse_reconciliation_adjustment',
        'warehouse_manual_adjustment'
    ) THEN
        IF NOT (
            (NEW.from_location_id IS NULL AND destination_type IS NOT DISTINCT FROM 'warehouse'::public.inventory_location_type)
            OR
            (NEW.to_location_id IS NULL AND source_type IS NOT DISTINCT FROM 'warehouse'::public.inventory_location_type)
        ) THEN
            RAISE EXCEPTION 'Warehouse adjustment must have exactly one warehouse endpoint.' USING ERRCODE = '23514';
        END IF;

    ELSIF NEW.movement_type = 'warehouse_write_off' THEN
        IF NEW.to_location_id IS NOT NULL OR source_type IS DISTINCT FROM 'warehouse'::public.inventory_location_type THEN
            RAISE EXCEPTION 'Warehouse write-off must move stock from a warehouse to an external endpoint.' USING ERRCODE = '23514';
        END IF;

    -- Existing physical inventory movements.

    ELSE

        IF NEW.from_location_id IS NULL
           OR NEW.to_location_id IS NULL
        THEN
            RAISE EXCEPTION
                'Physical inventory movements require both source and destination locations.';
        END IF;

        IF NEW.movement_type = 'warehouse_issue' THEN

            IF source_type <> 'warehouse'
               OR destination_type <> 'driver'
            THEN
                RAISE EXCEPTION
                    'warehouse_issue must move inventory from warehouse to driver.';
            END IF;

        ELSIF NEW.movement_type = 'client_delivery' THEN

            IF source_type <> 'driver'
               OR destination_type <> 'client_reserve'
            THEN
                RAISE EXCEPTION
                    'client_delivery must move inventory from driver to client reserve.';
            END IF;

        ELSIF NEW.movement_type = 'warehouse_return' THEN

            IF source_type <> 'driver'
               OR destination_type <> 'warehouse'
            THEN
                RAISE EXCEPTION
                    'warehouse_return must move inventory from driver to warehouse.';
            END IF;

        ELSE

            RAISE EXCEPTION
                'Unsupported inventory movement type: %',
                NEW.movement_type;

        END IF;

    END IF;

    RETURN NEW;
END;
$function$;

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
            IF NEW.movement_type IN ('supplier_receipt', 'warehouse_opening_adjustment', 'warehouse_reconciliation_adjustment', 'warehouse_manual_adjustment', 'warehouse_write_off') THEN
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


CREATE FUNCTION public.warehouse_reconciliation_guard_pending_rollout()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF NEW.movement_type IN ('warehouse_reconciliation_adjustment', 'warehouse_manual_adjustment', 'warehouse_write_off') THEN
        RAISE EXCEPTION 'Warehouse reconciliation operations are not enabled yet.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.warehouse_reconciliation_guard_pending_rollout() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER warehouse_reconciliation_pending_rollout_guard
BEFORE INSERT ON public.inventory_movements
FOR EACH ROW EXECUTE FUNCTION public.warehouse_reconciliation_guard_pending_rollout();
