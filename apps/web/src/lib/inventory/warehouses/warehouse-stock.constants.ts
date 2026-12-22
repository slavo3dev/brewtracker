import type {
  WarehouseStockAssignmentFilter,
  WarehouseStockFilters,
  WarehouseStockStatus,
  WarehouseStockStatusFilter,
} from "./warehouse-stock.types";

export const WAREHOUSE_STOCK_PAGE_SIZE = 20;

export const WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS = 200;

export const WAREHOUSE_STOCK_MAX_NOTES_LENGTH = 2000;

export const WAREHOUSE_STOCK_MAX_SUPPLIER_NAME_LENGTH = 200;

export const WAREHOUSE_STOCK_MAX_DELIVERY_REFERENCE_LENGTH = 200;

export const WAREHOUSE_STOCK_QUANTITY_UPPER_BOUND = 1_000_000_000;

export const WAREHOUSE_STOCK_STATUS_LABELS: Record<
  WarehouseStockStatus,
  string
> = {
  not_initialized: "Not initialized",
  in_stock: "In stock",
  low_stock: "Low stock",
  out_of_stock: "Out of stock",
};

export const WAREHOUSE_STOCK_STATUS_OPTIONS: {
  value: WarehouseStockStatusFilter;
  label: string;
}[] = [
  {
    value: "all",
    label: "All stock statuses",
  },
  {
    value: "in_stock",
    label: "In stock",
  },
  {
    value: "low_stock",
    label: "Low stock",
  },
  {
    value: "out_of_stock",
    label: "Out of stock",
  },
  {
    value: "not_initialized",
    label: "Not initialized",
  },
];

export const WAREHOUSE_STOCK_ASSIGNMENT_OPTIONS: {
  value: WarehouseStockAssignmentFilter;
  label: string;
}[] = [
  {
    value: "all",
    label: "All products",
  },
  {
    value: "active",
    label: "Active products",
  },
  {
    value: "inactive",
    label: "Inactive products",
  },
  {
    value: "unassigned",
    label: "Unassigned products",
  },
];

export const DEFAULT_WAREHOUSE_STOCK_FILTERS: WarehouseStockFilters = {
  search: "",
  status: "all",
  assignment: "all",
  page: 1,
};
