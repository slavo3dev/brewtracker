import "server-only";

import { createClient } from "@/lib/supabase/server";
import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";

import type { Database } from "@brewtracker/types";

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
  WAREHOUSE_HISTORY_PAGE_SIZE,
  WAREHOUSE_HISTORY_EVENT_LABELS,
} from "./warehouse-reconciliation.constants";

import type {
  WarehouseHistoryEvent,
  WarehouseHistoryEventType,
  WarehouseHistoryFilters,
  WarehouseHistoryResult,
} from "./warehouse-reconciliation.types";

type WarehouseAuditJson =
  Database["public"]["Tables"]["warehouse_audit_history"]["Row"]["new_values"];

// ============================================================
// Response parsing
// ============================================================

function readHistoryEventType(
  value: unknown,
): WarehouseHistoryEventType {
  const type = readString(value);

  if (
    !Object.prototype.hasOwnProperty.call(
      WAREHOUSE_HISTORY_EVENT_LABELS,
      type,
    )
  ) {
    throw new Error(
      "Unknown warehouse history event.",
    );
  }

  return type as WarehouseHistoryEventType;
}

function readNullableJsonObject(
  value: unknown,
): WarehouseAuditJson {
  if (value === null) {
    return null;
  }

  return readObject(value) as WarehouseAuditJson;
}

function parseWarehouseHistoryEvent(
  value: unknown,
): WarehouseHistoryEvent {
  const event = readObject(value);

  return {
    id: readString(event.id),

    warehouse_id: readString(event.warehouse_id),

    warehouse_name: readString(
      event.warehouse_name,
    ),

    warehouse_code: readString(event.warehouse_code),

    region: readNullableString(event.region),

    event_type: readHistoryEventType(
      event.event_type,
    ),

    product_id: readNullableString(
      event.product_id,
    ),

    product_assignment_id: readNullableString(
      event.product_assignment_id,
    ),

    performed_by: readNullableString(
      event.performed_by,
    ),

    performed_by_name: readNullableString(
      event.performed_by_name,
    ),

    previous_values: readNullableJsonObject(
      event.previous_values,
    ),

    new_values: readNullableJsonObject(
      event.new_values,
    ),

    reason: readNullableString(event.reason),

    created_at: readString(event.created_at),
  };
}

function parseWarehouseHistory(
  value: unknown,
): WarehouseHistoryResult {
  const result = readObject(value);

  return {
    warehouse_id: readString(result.warehouse_id),

    page: readNumber(result.page),

    page_size: readNumber(result.page_size),

    total_count: readNumber(result.total_count),

    items: readArray(result.items).map(
      parseWarehouseHistoryEvent,
    ),
  };
}

// ============================================================
// Load paginated warehouse audit history
// ============================================================

export async function getWarehouseHistory(
  warehouseId: string,
  filters: WarehouseHistoryFilters,
): Promise<WarehouseHistoryResult> {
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
      "Invalid warehouse history page.",
    );
  }

  const eventType =
    filters.eventType === "all"
      ? undefined
      : readHistoryEventType(filters.eventType);

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_get_history",
    {
      p_warehouse_id: warehouseId,

      p_page: filters.page,

      p_page_size: WAREHOUSE_HISTORY_PAGE_SIZE,

      ...(eventType !== undefined
        ? { p_event_type: eventType }
        : {}),
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseWarehouseHistory(data);
}