import type { Database } from "@brewtracker/types";

export type WarehouseStockInitialization =
  Database["public"]["Tables"]["warehouse_stock_initializations"]["Row"];

export type WarehouseStockInitializationItem =
  Database["public"]["Tables"]["warehouse_stock_initialization_items"]["Row"];

export type WarehouseSupplierReceipt =
  Database["public"]["Tables"]["warehouse_supplier_receipts"]["Row"];

export type WarehouseSupplierReceiptItem =
  Database["public"]["Tables"]["warehouse_supplier_receipt_items"]["Row"];

export type WarehouseStockStatus =
  | "not_initialized"
  | "in_stock"
  | "low_stock"
  | "out_of_stock";

export type WarehouseStockStatusFilter = WarehouseStockStatus | "all";

export type WarehouseStockAssignmentFilter =
  | "all"
  | "active"
  | "inactive"
  | "unassigned";

export type WarehouseStockProductConfiguration = {
  product_id: string;
  product_name: string;
  sku: string | null;
  base_unit: string;
  issue_unit: string;
  units_per_issue_unit: number;
  package_description: string | null;
  allows_loose_units: boolean;
  allows_partial_base_unit: boolean;
  product_is_active: boolean;
};

export type WarehouseStockProduct = WarehouseStockProductConfiguration & {
  category: string | null;

  assignment_id: string | null;
  assignment_is_active: boolean;
  display_order: number | null;

  ledger_balance: number;
  on_hand_quantity: number | null;

  minimum_stock_level: number | null;
  par_level: number | null;
  suggested_replenishment: number | null;

  stock_status: WarehouseStockStatus;
};

export type WarehouseStockOverview = {
  warehouse_id: string;
  warehouse_name: string;
  warehouse_status: Database["public"]["Enums"]["warehouse_status"];

  is_initialized: boolean;
  initialized_at: string | null;

  products: WarehouseStockProduct[];
};

export type WarehouseStockStatistics = {
  trackedProducts: number;
  activeProducts: number;
  inactiveProducts: number;
  unassignedProducts: number;

  inStock: number | null;
  lowStock: number | null;
  outOfStock: number | null;
};

export type WarehouseStockFilters = {
  search: string;
  status: WarehouseStockStatusFilter;
  assignment: WarehouseStockAssignmentFilter;
  page: number;
};

export type WarehouseStockInitializationProduct =
  WarehouseStockProductConfiguration & {
    assignment_id: string | null;
    assignment_is_active: boolean | null;
    ledger_balance: number;
  };

export type WarehouseStockInitializationPreview = {
  warehouse_id: string;
  warehouse_name: string;
  snapshot_token: string;
  products: WarehouseStockInitializationProduct[];
};

export type WarehouseStockInitializationInputItem = {
  productId: string;
  countedQuantity: string;
};

export type InitializeWarehouseStockInput = {
  warehouseId: string;
  idempotencyKey: string;
  snapshotToken: string;
  items: WarehouseStockInitializationInputItem[];
  notes: string;
};

export type WarehouseReceiptPackagingSnapshot = Pick<
  WarehouseStockProductConfiguration,
  | "base_unit"
  | "issue_unit"
  | "units_per_issue_unit"
  | "package_description"
  | "allows_loose_units"
  | "allows_partial_base_unit"
>;

export type WarehouseSupplierReceiptInputItem = {
  productId: string;
  issueQuantity: string;
  looseQuantity: string;
  expectedPackaging?: WarehouseReceiptPackagingSnapshot;
};

export type RecordWarehouseSupplierReceiptInput = {
  warehouseId: string;
  idempotencyKey: string;
  supplierName: string;
  deliveryReference: string;
  receivedAt: string;
  notes: string;
  items: WarehouseSupplierReceiptInputItem[];
};

export type WarehouseStockInitializationRpcItem = {
  product_id: string;
  counted_quantity: number;
};

export type WarehouseSupplierReceiptRpcItem = {
  product_id: string;
  issue_quantity: number;
  loose_quantity: number;
  expected_packaging?: WarehouseReceiptPackagingSnapshot;
};

export type WarehouseStockActionResult =
  | {
      success: true;
      id: string;
    }
  | {
      success: false;
      error: string;
    };

export type WarehouseStockInitializationPreviewResult =
  | {
      success: true;
      preview: WarehouseStockInitializationPreview;
    }
  | {
      success: false;
      error: string;
    };

export type WarehouseStockSummary = {
  warehouseId: string;
  isInitialized: boolean;
  activeProductCount: number;
  inStockCount: number | null;
  lowStockCount: number | null;
  outOfStockCount: number | null;
};

export type ResolveWarehouseSupplierReceiptInput = {
  warehouseId: string;
  idempotencyKey: string;
};

export type WarehouseSupplierReceiptResolution =
  | {
      status: "recorded";
      receiptId: string;
    }
  | {
      status: "cancelled";
      receiptId: null;
    };

export type WarehouseSupplierReceiptResolutionResult =
  | {
      success: true;
      resolution: WarehouseSupplierReceiptResolution;
    }
  | {
      success: false;
      error: string;
    };
