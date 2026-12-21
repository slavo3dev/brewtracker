import type { Database } from "@brewtracker/types";

import type { WarehouseStockSummary } from "./warehouse-stock.types";

export type Warehouse = Database["public"]["Tables"]["warehouses"]["Row"];

export type WarehouseStatus = Database["public"]["Enums"]["warehouse_status"];

export type WarehouseProduct =
  Database["public"]["Tables"]["warehouse_inventory_products"]["Row"];

export type WarehouseAuditEvent =
  Database["public"]["Tables"]["warehouse_audit_history"]["Row"];

export type ManagedWarehouse = Warehouse & {
  assignedProductCount: number;
  stockSummary: WarehouseStockSummary | null;
};

export type WarehouseFilters = {
  search: string;
  status: WarehouseStatus | "all";
  region: string;
  page: number;
};

export type WarehouseListResult = {
  warehouses: ManagedWarehouse[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type WarehouseStatistics = {
  total: number;
  active: number;
  archived: number;
};

export type WarehouseFormInput = {
  name: string;
  code: string;
  region: string;
  address: string;
  city: string;
  contactPerson: string;
  contactPhone: string;
  notes: string;
  latitude: string;
  longitude: string;
  geofenceRadiusFeet: string;
};

export type UpdateWarehouseInput = WarehouseFormInput & {
  warehouseId: string;
};

export type WarehouseActionResult =
  | { success: true }
  | { success: false; error: string };

export type WarehouseOperation =
  | {
      type: "archive";
      warehouseId: string;
      reason: string;
      confirmPhysicalStockEmpty: boolean;
    }
  | {
      type: "restore";
      warehouseId: string;
      reason: string;
    }
  | {
      type: "delete";
      warehouseId: string;
      confirmation: string;
      reason: string;
    };

export type WarehouseOperationType = WarehouseOperation["type"];

export type WarehouseMenuAction = "edit" | WarehouseOperationType;

export type WarehouseDetails = Warehouse & {
  assignedProductCount: number;
  activeProductCount: number;
  inventoryLocationId: string | null;
};

export type WarehouseDetailsTab =
  | "overview"
  | "products"
  | "stock"
  | "movements"
  | "machines"
  | "history";

export type WarehouseDetailsTabConfig = {
  id: WarehouseDetailsTab;
  label: string;
  enabled: boolean;
};
