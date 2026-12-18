import type { Database } from "@brewtracker/types";

import type {
  WarehouseProduct,
} from "./warehouse.types";

export type InventoryProduct =
  Database["public"]["Tables"]["inventory_products"]["Row"];

export type WarehouseCatalogProduct = Pick<
  InventoryProduct,
  | "id"
  | "name"
  | "sku"
  | "category"
  | "base_unit"
  | "issue_unit"
  | "units_per_issue_unit"
  | "package_description"
  | "allows_loose_units"
  | "allows_partial_base_unit"
  | "is_active"
>;

export type AssignedWarehouseProduct =
  WarehouseProduct & {
    product: WarehouseCatalogProduct;
  };

export type WarehouseProductsData = {
  assignments: AssignedWarehouseProduct[];
  availableProducts: WarehouseCatalogProduct[];
};

export type AssignWarehouseProductInput = {
  warehouseId: string;
  productId: string;
  minimumStockLevel: string;
  parLevel: string;
  displayOrder: string;
};

export type UpdateWarehouseProductInput = {
  warehouseId: string;
  assignmentId: string;
  minimumStockLevel: string;
  parLevel: string;
  displayOrder: string;
};

export type BulkAssignWarehouseProductsInput = {
  warehouseId: string;
  productIds: string[];
  minimumStockLevel: string;
  parLevel: string;
};

export type WarehouseProductOperation =
  | {
      type: "activate";
      warehouseId: string;
      assignmentId: string;
      reason: string;
    }
  | {
      type: "deactivate" | "remove";
      warehouseId: string;
      assignmentId: string;
      reason: string;
      confirmPhysicalStockEmpty: boolean;
    };

export type WarehouseProductOperationType =
  WarehouseProductOperation["type"];

export type WarehouseProductMenuAction =
  | "edit"
  | WarehouseProductOperationType;