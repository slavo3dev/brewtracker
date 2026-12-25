import "server-only";

import { createClient } from "@/lib/supabase/server";
import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";

import {
  getWarehouseStockDatabaseError,
  readObject,
  readString,
  readNullableString,
  readNumber,
  readArray,
} from "./warehouse-stock.service";

import {
  validateWarehouseStockUuid,
} from "./warehouse-stock.validation";

import {
  WAREHOUSE_MOVEMENTS_PAGE_SIZE,
  WAREHOUSE_MOVEMENT_TYPE_LABELS,
  WAREHOUSE_ADJUSTMENT_TYPES,
} from "./warehouse-reconciliation.constants";

import type {
  WarehouseMovement,
  WarehouseMovementType,
  WarehouseMovementDirection,
  WarehouseAdjustmentType,
  WarehouseMovementFilters,
  WarehouseMovementsResult,
} from "./warehouse-reconciliation.types";

// ============================================================
// Response parsing
// ============================================================

function readMovementType(
  value: unknown,
): WarehouseMovementType {
  const type = readString(value);

  if (
    !Object.prototype.hasOwnProperty.call(
      WAREHOUSE_MOVEMENT_TYPE_LABELS,
      type,
    )
  ) {
    throw new Error(
      "Unknown warehouse movement type.",
    );
  }

  return type as WarehouseMovementType;
}

function readMovementDirection(
  value: unknown,
): WarehouseMovementDirection {
  if (
    value !== "incoming" &&
    value !== "outgoing"
  ) {
    throw new Error(
      "Invalid warehouse movement direction.",
    );
  }

  return value;
}

function readAdjustmentType(
  value: unknown,
): WarehouseAdjustmentType | null {
  if (value === null) {
    return null;
  }

  const type = readString(
    value,
  ) as WarehouseAdjustmentType;

  if (!WAREHOUSE_ADJUSTMENT_TYPES.includes(type)) {
    throw new Error(
      "Invalid warehouse adjustment type.",
    );
  }

  return type;
}

function parseWarehouseMovement(
  value: unknown,
): WarehouseMovement {
  const movement = readObject(value);

  return {
    id: readString(movement.id),

    movement_type: readMovementType(
      movement.movement_type,
    ),

    product_id: readString(movement.product_id),

    product_name: readString(movement.product_name),

    sku: readNullableString(movement.sku),

    direction: readMovementDirection(
      movement.direction,
    ),

    signed_quantity: readNumber(
      movement.signed_quantity,
    ),

    normalized_quantity: readNumber(
      movement.normalized_quantity,
    ),

    normalized_unit: readString(
      movement.normalized_unit,
    ),

    entered_issue_quantity: readNumber(
      movement.entered_issue_quantity,
    ),

    entered_loose_quantity: readNumber(
      movement.entered_loose_quantity,
    ),

    base_unit_snapshot: readString(
      movement.base_unit_snapshot,
    ),

    issue_unit_snapshot: readString(
      movement.issue_unit_snapshot,
    ),

    units_per_issue_unit_snapshot: readNumber(
      movement.units_per_issue_unit_snapshot,
    ),

    package_description_snapshot:
      readNullableString(
        movement.package_description_snapshot,
      ),

    from_location_id: readNullableString(
      movement.from_location_id,
    ),

    to_location_id: readNullableString(
      movement.to_location_id,
    ),

    recorded_by: readNullableString(
      movement.recorded_by,
    ),

    recorded_by_name: readNullableString(
      movement.recorded_by_name,
    ),

    occurred_at: readString(movement.occurred_at),

    reconciliation_id: readNullableString(
      movement.reconciliation_id,
    ),

    adjustment_id: readNullableString(
      movement.adjustment_id,
    ),

    adjustment_type: readAdjustmentType(
      movement.adjustment_type,
    ),

    receipt_id: readNullableString(
      movement.receipt_id,
    ),

    initialization_id: readNullableString(
      movement.initialization_id,
    ),

    supplier_name: readNullableString(
      movement.supplier_name,
    ),

    delivery_reference: readNullableString(
      movement.delivery_reference,
    ),

    reason: readNullableString(movement.reason),
  };
}

function parseWarehouseMovements(
  value: unknown,
): WarehouseMovementsResult {
  const result = readObject(value);

  return {
    warehouse_id: readString(result.warehouse_id),

    page: readNumber(result.page),

    page_size: readNumber(result.page_size),

    total_count: readNumber(result.total_count),

    items: readArray(result.items).map(
      parseWarehouseMovement,
    ),
  };
}

// ============================================================
// Date filter validation
// ============================================================

function parseDateBoundary(
  value: string,
  exclusiveUpperBoundary = false,
): string | undefined {
  if (!value) {
    return undefined;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(
      "Invalid movement filter date.",
    );
  }

  const date = new Date(
    `${value}T00:00:00.000Z`,
  );

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new Error(
      "Invalid movement filter date.",
    );
  }

  if (exclusiveUpperBoundary) {
    date.setUTCDate(date.getUTCDate() + 1);
  }

  return date.toISOString();
}

// ============================================================
// Load paginated warehouse movements
// ============================================================

export async function getWarehouseMovements(
  warehouseId: string,
  filters: WarehouseMovementFilters,
): Promise<WarehouseMovementsResult> {
  await requireInventoryManager();

  validateWarehouseStockUuid(
    warehouseId,
    "Warehouse",
  );

  if (
    !Number.isInteger(filters.page) ||
    filters.page < 1 ||
    filters.page > 2147483647
  ) {
    throw new Error(
      "Invalid movement page.",
    );
  }

  const productId =
    filters.productId === "all"
      ? undefined
      : filters.productId;

  if (productId !== undefined) {
    validateWarehouseStockUuid(
      productId,
      "Product",
    );
  }

  const movementType =
    filters.movementType === "all"
      ? undefined
      : readMovementType(filters.movementType);

  const dateFrom = parseDateBoundary(
    filters.dateFrom,
  );

  const dateTo = parseDateBoundary(
    filters.dateTo,
    true,
  );

  if (
    dateFrom &&
    dateTo &&
    Date.parse(dateFrom) >= Date.parse(dateTo)
  ) {
    throw new Error(
      "The start date cannot be after the end date.",
    );
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_get_movements",
    {
      p_warehouse_id: warehouseId,

      p_page: filters.page,

      p_page_size: WAREHOUSE_MOVEMENTS_PAGE_SIZE,

      ...(productId !== undefined
        ? { p_product_id: productId }
        : {}),

      ...(movementType !== undefined
        ? { p_movement_type: movementType }
        : {}),

      ...(dateFrom !== undefined
        ? { p_date_from: dateFrom }
        : {}),

      ...(dateTo !== undefined
        ? { p_date_to: dateTo }
        : {}),
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseWarehouseMovements(data);
}