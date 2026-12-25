import type { Database } from "@brewtracker/types";

import type {
  WarehouseStockInitializationProduct,
  WarehouseReceiptPackagingSnapshot,
} from "./warehouse-stock.types";

// ============================================================
// Database records
// ============================================================

export type WarehouseStockReconciliation =
  Database["public"]["Tables"]["warehouse_stock_reconciliations"]["Row"];

export type WarehouseStockReconciliationItem =
  Database["public"]["Tables"]["warehouse_stock_reconciliation_items"]["Row"];

export type WarehouseStockAdjustment =
  Database["public"]["Tables"]["warehouse_stock_adjustments"]["Row"];

export type WarehouseMovementType =
  Database["public"]["Enums"]["inventory_movement_type"];

// ============================================================
// Reconciliation preview
// ============================================================

export type WarehouseReconciliationProduct =
  WarehouseStockInitializationProduct;

export type WarehouseReconciliationPreview = {
  warehouse_id: string;
  warehouse_name: string;
  initialized_at: string;
  snapshot_token: string;
  products: WarehouseReconciliationProduct[];
};

// ============================================================
// Physical reconciliation input
// ============================================================

export type WarehouseReconciliationInputItem = {
  productId: string;
  countedQuantity: string;
  reason: string;
};

export type ConfirmWarehouseReconciliationInput = {
  warehouseId: string;
  idempotencyKey: string;
  snapshotToken: string;
  notes: string;
  items: WarehouseReconciliationInputItem[];
};

export type WarehouseReconciliationRpcItem = {
  product_id: string;
  counted_quantity: number;
  reason: string | null;
};

// ============================================================
// Reconciliation calculations
// ============================================================

export type WarehouseReconciliationCalculation = {
  expectedQuantity: number;
  countedQuantity: number;
  adjustmentQuantity: number;
  hasDiscrepancy: boolean;
};

export type WarehouseReconciliationStatistics = {
  totalProducts: number;
  countedProducts: number;
  matchingProducts: number;
  discrepancyProducts: number;
  positiveDiscrepancies: number;
  negativeDiscrepancies: number;
};

// ============================================================
// Manual adjustment and write-off
// ============================================================

export type WarehouseAdjustmentType =
  | "positive_adjustment"
  | "negative_adjustment"
  | "write_off";

export type RecordWarehouseAdjustmentInput = {
  warehouseId: string;
  idempotencyKey: string;
  productId: string;
  adjustmentType: WarehouseAdjustmentType;
  quantity: string;
  expectedBalance: number;
  expectedPackaging: WarehouseReceiptPackagingSnapshot;
  reason: string;
};

export type WarehouseAdjustmentCalculation = {
  previousBalance: number;
  adjustmentQuantity: number;
  resultingBalance: number;
};

// ============================================================
// Movement history
// ============================================================

export type WarehouseMovementDirection =
  | "incoming"
  | "outgoing";

export type WarehouseMovement = {
  id: string;
  movement_type: WarehouseMovementType;

  product_id: string;
  product_name: string;
  sku: string | null;

  direction: WarehouseMovementDirection;
  signed_quantity: number;
  normalized_quantity: number;
  normalized_unit: string;

  entered_issue_quantity: number;
  entered_loose_quantity: number;

  base_unit_snapshot: string;
  issue_unit_snapshot: string;
  units_per_issue_unit_snapshot: number;
  package_description_snapshot: string | null;

  from_location_id: string | null;
  to_location_id: string | null;

  recorded_by: string | null;
  recorded_by_name: string | null;
  occurred_at: string;

  reconciliation_id: string | null;
  adjustment_id: string | null;
  adjustment_type: WarehouseAdjustmentType | null;

  receipt_id: string | null;
  initialization_id: string | null;

  supplier_name: string | null;
  delivery_reference: string | null;
  reason: string | null;
};

export type WarehouseMovementFilters = {
  productId: string;
  movementType: WarehouseMovementType | "all";
  dateFrom: string;
  dateTo: string;
  page: number;
};

// ============================================================
// Audit history
// ============================================================

export type WarehouseHistoryEventType =
  | "warehouse_created"
  | "warehouse_updated"
  | "geofence_updated"
  | "warehouse_archived"
  | "warehouse_restored"
  | "warehouse_deleted"
  | "product_assigned"
  | "product_updated"
  | "product_activated"
  | "product_deactivated"
  | "product_removed"
  | "stock_initialized"
  | "supplier_receipt_recorded"
  | "stock_reconciled"
  | "stock_positive_adjustment"
  | "stock_negative_adjustment"
  | "stock_written_off";

export type WarehouseHistoryEvent =
  Database["public"]["Tables"]["warehouse_audit_history"]["Row"] & {
    performed_by_name: string | null;
  };

export type WarehouseHistoryFilters = {
  eventType: WarehouseHistoryEventType | "all";
  page: number;
};

// ============================================================
// Paginated responses
// ============================================================

export type WarehousePaginatedResult<T> = {
  warehouse_id: string;
  page: number;
  page_size: number;
  total_count: number;
  items: T[];
};

export type WarehouseMovementsResult =
  WarehousePaginatedResult<WarehouseMovement>;

export type WarehouseHistoryResult =
  WarehousePaginatedResult<WarehouseHistoryEvent>;

// ============================================================
// Reconciliation details
// ============================================================

export type WarehouseReconciliationDetailItem = {
  id: string;
  product_id: string;
  product_name: string;
  sku: string | null;
  expected_quantity: number;
  counted_quantity: number;
  adjustment_quantity: number;
  reason: string | null;
  base_unit_snapshot: string;
  movement_id: string | null;
};

export type WarehouseReconciliationDetails = {
  id: string;
  warehouse_id: string;
  confirmed_by: string;
  confirmed_by_name: string | null;
  confirmed_at: string;
  notes: string | null;
  items: WarehouseReconciliationDetailItem[];
};

// ============================================================
// Server action results
// ============================================================

export type WarehouseReconciliationActionResult =
  | {
      success: true;
      id: string;
    }
  | {
      success: false;
      error: string;
    };

export type WarehouseReconciliationPreviewResult =
  | {
      success: true;
      preview: WarehouseReconciliationPreview;
    }
  | {
      success: false;
      error: string;
    };

export type WarehouseReconciliationDetailsResult =
  | {
      success: true;
      details: WarehouseReconciliationDetails;
    }
  | {
      success: false;
      error: string;
    };

// ============================================================
// Pending transaction recovery
// ============================================================

export type PendingWarehouseReconciliationTransaction =
  | {
      type: "reconciliation";
      request: ConfirmWarehouseReconciliationInput;
    }
  | {
      type: "adjustment";
      request: RecordWarehouseAdjustmentInput;
    };

// ============================================================
// Pending transaction resolution
// ============================================================

export type WarehouseReconciliationTransactionType =
  PendingWarehouseReconciliationTransaction["type"];

export type ResolveWarehouseReconciliationTransactionInput = {
  warehouseId: string;
  idempotencyKey: string;
  transactionType: WarehouseReconciliationTransactionType;
};

export type WarehouseReconciliationTransactionResolution =
  | {
      status: "recorded";
      id: string;
    }
  | {
      status: "cancelled";
      id: null;
    };

export type WarehouseReconciliationTransactionResolutionResult =
  | {
      success: true;
      resolution: WarehouseReconciliationTransactionResolution;
    }
  | {
      success: false;
      error: string;
    };