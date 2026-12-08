-- INV-V3-07-C / Stage 3.2
-- Disable creation and use of machine inventory locations and machine_refill movements.
-- Keep historical data, enums, and other inventory paths intact.

DROP TRIGGER IF EXISTS create_machine_inventory_location ON public.machines;

CREATE OR REPLACE FUNCTION public.create_inventory_location_for_entity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_TABLE_NAME = 'warehouses' THEN
    INSERT INTO public.inventory_locations (location_type, warehouse_id)
    VALUES ('warehouse', NEW.id)
    ON CONFLICT DO NOTHING;
  ELSIF TG_TABLE_NAME = 'clients' THEN
    INSERT INTO public.inventory_locations (location_type, client_id)
    VALUES ('client_reserve', NEW.id)
    ON CONFLICT DO NOTHING;
  ELSIF TG_TABLE_NAME = 'users' AND NEW.role = 'driver' THEN
    INSERT INTO public.inventory_locations (location_type, driver_id)
    VALUES ('driver', NEW.id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_inventory_location_id(
  p_location_type public.inventory_location_type,
  p_entity_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $function$
DECLARE
  result_id uuid;
BEGIN
  CASE p_location_type
    WHEN 'warehouse' THEN
      SELECT id INTO result_id
      FROM public.inventory_locations
      WHERE location_type = 'warehouse' AND warehouse_id = p_entity_id;
    WHEN 'driver' THEN
      SELECT id INTO result_id
      FROM public.inventory_locations
      WHERE location_type = 'driver' AND driver_id = p_entity_id;
    WHEN 'client_reserve' THEN
      SELECT id INTO result_id
      FROM public.inventory_locations
      WHERE location_type = 'client_reserve' AND client_id = p_entity_id;
    ELSE
      RAISE EXCEPTION 'Unsupported inventory location type: %', p_location_type;
  END CASE;

  RETURN result_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_inventory_movement_path()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  source_type public.inventory_location_type;
  destination_type public.inventory_location_type;
BEGIN
  IF NEW.movement_type = 'adjustment' THEN
    RAISE EXCEPTION 'Inventory adjustments must use the dedicated reconciliation workflow.';
  END IF;

  -- Reject retired movement types before looking up location IDs.
  IF NEW.movement_type = 'machine_refill' THEN
    RAISE EXCEPTION 'Machine refill inventory movements are no longer supported.';
  END IF;

  IF NEW.from_location_id IS NULL OR NEW.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Physical inventory movements require both source and destination locations.';
  END IF;

  SELECT location_type INTO source_type
  FROM public.inventory_locations
  WHERE id = NEW.from_location_id;

  SELECT location_type INTO destination_type
  FROM public.inventory_locations
  WHERE id = NEW.to_location_id;

  IF source_type IS NULL OR destination_type IS NULL THEN
    RAISE EXCEPTION 'Inventory movement contains an invalid inventory location.';
  END IF;

  IF NEW.movement_type = 'warehouse_issue' THEN
    IF source_type <> 'warehouse' OR destination_type <> 'driver' THEN
      RAISE EXCEPTION 'warehouse_issue must move inventory from warehouse to driver.';
    END IF;
  ELSIF NEW.movement_type = 'client_delivery' THEN
    IF source_type <> 'driver' OR destination_type <> 'client_reserve' THEN
      RAISE EXCEPTION 'client_delivery must move inventory from driver to client reserve.';
    END IF;
  ELSIF NEW.movement_type = 'warehouse_return' THEN
    IF source_type <> 'driver' OR destination_type <> 'warehouse' THEN
      RAISE EXCEPTION 'warehouse_return must move inventory from driver to warehouse.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported inventory movement type: %', NEW.movement_type;
  END IF;

  RETURN NEW;
END;
$function$;
