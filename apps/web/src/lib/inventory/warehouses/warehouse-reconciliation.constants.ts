import type {
  WarehouseAdjustmentType,
  WarehouseMovementType,
  WarehouseMovementFilters,
  WarehouseHistoryEventType,
  WarehouseHistoryFilters,
} from "./warehouse-reconciliation.types";

export const WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH = 2000;

export const WAREHOUSE_MOVEMENTS_PAGE_SIZE = 20;

export const WAREHOUSE_HISTORY_PAGE_SIZE = 20;

// ============================================================
// Adjustment types
// ============================================================

export const WAREHOUSE_ADJUSTMENT_TYPES = [
  "positive_adjustment",
  "negative_adjustment",
  "write_off",
] as const satisfies readonly WarehouseAdjustmentType[];

export const WAREHOUSE_ADJUSTMENT_LABELS: Record<
  WarehouseAdjustmentType,
  string
> = {
  positive_adjustment: "Positive adjustment",
  negative_adjustment: "Negative adjustment",
  write_off: "Write-off",
};

// ============================================================
// Movement types
// ============================================================

export const WAREHOUSE_MOVEMENT_TYPE_LABELS: Record<
  WarehouseMovementType,
  string
> = {
  warehouse_issue: "Warehouse issue",
  client_delivery: "Client delivery",
  machine_refill: "Machine refill",
  warehouse_return: "Warehouse return",
  adjustment: "Legacy adjustment",
  supplier_receipt: "Supplier receipt",
  warehouse_opening_adjustment: "Opening stock adjustment",
  warehouse_reconciliation_adjustment: "Physical reconciliation",
  warehouse_manual_adjustment: "Manual adjustment",
  warehouse_write_off: "Write-off",
};

export const WAREHOUSE_MOVEMENT_TYPE_OPTIONS = [
  {
    value: "all" as const,
    label: "All movement types",
  },
  ...(
    Object.keys(
      WAREHOUSE_MOVEMENT_TYPE_LABELS,
    ) as WarehouseMovementType[]
  ).map((value) => ({
    value,
    label: WAREHOUSE_MOVEMENT_TYPE_LABELS[value],
  })),
];

export const DEFAULT_WAREHOUSE_MOVEMENT_FILTERS:
  WarehouseMovementFilters = {
    productId: "all",
    movementType: "all",
    dateFrom: "",
    dateTo: "",
    page: 1,
  };

// ============================================================
// History events
// ============================================================

export const WAREHOUSE_HISTORY_EVENT_LABELS: Record<
  WarehouseHistoryEventType,
  string
> = {
  warehouse_created: "Warehouse created",
  warehouse_updated: "Warehouse updated",
  geofence_updated: "Geofence updated",
  warehouse_archived: "Warehouse archived",
  warehouse_restored: "Warehouse restored",
  warehouse_deleted: "Warehouse deleted",

  product_assigned: "Product assigned",
  product_updated: "Product configuration updated",
  product_activated: "Product activated",
  product_deactivated: "Product deactivated",
  product_removed: "Product removed",

  stock_initialized: "Stock initialized",
  supplier_receipt_recorded: "Supplier receipt recorded",

  stock_reconciled: "Physical stock reconciliation",
  stock_positive_adjustment: "Positive stock adjustment",
  stock_negative_adjustment: "Negative stock adjustment",
  stock_written_off: "Stock write-off",
};

export const WAREHOUSE_HISTORY_EVENT_OPTIONS = [
  {
    value: "all" as const,
    label: "All events",
  },
  ...(
    Object.keys(
      WAREHOUSE_HISTORY_EVENT_LABELS,
    ) as WarehouseHistoryEventType[]
  ).map((value) => ({
    value,
    label: WAREHOUSE_HISTORY_EVENT_LABELS[value],
  })),
];

export const DEFAULT_WAREHOUSE_HISTORY_FILTERS:
  WarehouseHistoryFilters = {
    eventType: "all",
    page: 1,
  };