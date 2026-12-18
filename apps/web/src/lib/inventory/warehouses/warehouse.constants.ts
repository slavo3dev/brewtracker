import type {
  WarehouseStatus,
  WarehouseOperationType,
  WarehouseDetailsTabConfig,
} from "./warehouse.types";

export const WAREHOUSE_PAGE_SIZE = 20;

export const WAREHOUSES_PATH =
  "/dashboard/inventory/warehouses";

export const WAREHOUSE_STATUSES = [
  "active",
  "archived",
] as const satisfies readonly WarehouseStatus[];

export const WAREHOUSE_STATUS_LABELS: Record<
  WarehouseStatus,
  string
> = {
  active: "Active",
  archived: "Archived",
};

export const WAREHOUSE_STATUS_CLASSES: Record<
  WarehouseStatus,
  string
> = {
  active: "bg-emerald-100 text-emerald-800",
  archived: "bg-red-100 text-red-800",
};

export const WAREHOUSE_OPERATION_LABELS: Record<
  WarehouseOperationType,
  string
> = {
  archive: "Archive warehouse",
  restore: "Restore warehouse",
  delete: "Delete permanently",
};

export const WAREHOUSE_OPERATION_SUCCESS: Record<
  WarehouseOperationType,
  string
> = {
  archive: "Warehouse archived successfully.",
  restore: "Warehouse restored successfully.",
  delete: "Warehouse deleted successfully.",
};

export const WAREHOUSE_DELETE_CONFIRMATION = "DELETE";

export const WAREHOUSE_REASON_MAX_LENGTH = 500;

export const WAREHOUSE_NAME_MAX_LENGTH = 200;

export const WAREHOUSE_CODE_MAX_LENGTH = 100;

export const WAREHOUSE_REGION_MAX_LENGTH = 100;

export const WAREHOUSE_SEARCH_MAX_LENGTH = 100;

export const WAREHOUSE_DEFAULT_RADIUS_METERS = 150;

export const WAREHOUSE_DETAILS_TABS = [
  {
    id: "overview",
    label: "Overview",
    enabled: true,
  },
  {
    id: "products",
    label: "Products",
    enabled: true,
  },
  {
    id: "stock",
    label: "Stock",
    enabled: false,
  },
  {
    id: "movements",
    label: "Movements",
    enabled: false,
  },
  {
    id: "machines",
    label: "Machines",
    enabled: false,
  },
  {
    id: "history",
    label: "History",
    enabled: false,
  },
] as const satisfies readonly WarehouseDetailsTabConfig[];