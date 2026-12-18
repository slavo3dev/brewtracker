import "server-only";

import { createClient } from "@/lib/supabase/server";

import {
  requireInventoryManager,
} from "@/lib/auth/require-inventory-manager";

import {
  getWarehouseDetails,
} from "./warehouse-details.service";

import {
  getWarehouseDatabaseError,
} from "./warehouse.service";

import {
  isUuid,
} from "./warehouse.validation";

import {
  validateAssignWarehouseProduct,
  MAX_BULK_PRODUCT_ASSIGNMENTS,
  validateUpdateWarehouseProduct,
  validateBulkAssignWarehouseProducts,
  validateWarehouseProductOperation,
} from "./warehouse-product.validation";

import type {
  AssignedWarehouseProduct,
  AssignWarehouseProductInput,
  WarehouseCatalogProduct,
  WarehouseProductsData,
  UpdateWarehouseProductInput,
  BulkAssignWarehouseProductsInput,
  WarehouseProductOperation,
} from "./warehouse-product.types";

const PRODUCT_SELECT = `
  id,
  name,
  sku,
  category,
  base_unit,
  issue_unit,
  units_per_issue_unit,
  package_description,
  allows_loose_units,
  allows_partial_base_unit,
  is_active
` as const;

const QUERY_PAGE_SIZE = 500;

async function getWarehouseProductAssignments(
  warehouseId: string,
): Promise<AssignedWarehouseProduct[]> {
  const supabase = await createClient();

  const assignments: AssignedWarehouseProduct[] =
    [];

  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("warehouse_inventory_products")
      .select(`
        *,
        product:inventory_products!warehouse_inventory_products_product_id_fkey(
          ${PRODUCT_SELECT}
        )
      `)
      .eq("warehouse_id", warehouseId)
      .order("display_order", {
        ascending: true,
      })
      .order("id", {
        ascending: true,
      })
      .range(
        offset,
        offset + QUERY_PAGE_SIZE - 1,
      );

    if (error) {
      throw new Error(
        `Unable to load warehouse products: ${error.message}`,
      );
    }

    const rows = data ?? [];

    for (const row of rows) {
      if (!row.product) {
        throw new Error(
          "An assigned warehouse product is unavailable.",
        );
      }

      assignments.push({
        ...row,
        product: row.product,
      });
    }

    if (rows.length < QUERY_PAGE_SIZE) {
      break;
    }

    offset += QUERY_PAGE_SIZE;
  }

  return assignments;
}

async function getActiveCatalogProducts():
  Promise<WarehouseCatalogProduct[]> {
  const supabase = await createClient();

  const products: WarehouseCatalogProduct[] =
    [];

  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("inventory_products")
      .select(PRODUCT_SELECT)
      .eq("is_active", true)
      .order("name", {
        ascending: true,
      })
      .order("id", {
        ascending: true,
      })
      .range(
        offset,
        offset + QUERY_PAGE_SIZE - 1,
      );

    if (error) {
      throw new Error(
        `Unable to load inventory catalog: ${error.message}`,
      );
    }

    const rows = data ?? [];

    products.push(...rows);

    if (rows.length < QUERY_PAGE_SIZE) {
      break;
    }

    offset += QUERY_PAGE_SIZE;
  }

  return products;
}

export async function getWarehouseProductsData(
  warehouseId: string,
): Promise<WarehouseProductsData> {
  const warehouse =
    await getWarehouseDetails(warehouseId);

  if (!warehouse) {
    throw new Error(
      "Warehouse not found or unavailable.",
    );
  }

  const [assignments, catalog] =
    await Promise.all([
      getWarehouseProductAssignments(
        warehouseId,
      ),

      warehouse.status === "active"
        ? getActiveCatalogProducts()
        : Promise.resolve([]),
    ]);

  const assignedProductIds = new Set(
    assignments.map(
      (assignment) => assignment.product_id,
    ),
  );

  const availableProducts = catalog.filter(
    (product) =>
      !assignedProductIds.has(product.id),
  );

  return {
    assignments,
    availableProducts,
  };
}

export async function assignWarehouseProduct(
  input: AssignWarehouseProductInput,
): Promise<void> {
  await requireInventoryManager();

  if (!isUuid(input.warehouseId)) {
    throw new Error(
      "Invalid warehouse identifier.",
    );
  }

  if (!isUuid(input.productId)) {
    throw new Error(
      "Invalid product identifier.",
    );
  }

  const warehouse =
    await getWarehouseDetails(
      input.warehouseId,
    );

  if (!warehouse) {
    throw new Error(
      "Warehouse not found or unavailable.",
    );
  }

  if (warehouse.status !== "active") {
    throw new Error(
      "Products cannot be assigned to archived warehouses.",
    );
  }

  const supabase = await createClient();

  const productResult = await supabase
    .from("inventory_products")
    .select(PRODUCT_SELECT)
    .eq("id", input.productId)
    .maybeSingle();

  if (productResult.error) {
    throw getWarehouseDatabaseError(
      productResult.error,
    );
  }

  if (!productResult.data) {
    throw new Error(
      "Inventory product not found.",
    );
  }

  const values =
    validateAssignWarehouseProduct(
      input,
      productResult.data,
    );

  const { error } = await supabase.rpc(
    "warehouse_management_assign_product",
    {
      p_warehouse_id: values.warehouseId,
      p_product_id: values.productId,
      p_minimum_stock_level:
        values.minimumStockLevel,
      p_par_level: values.parLevel,
      p_display_order: values.displayOrder,
    },
  );

  if (error?.code === "23505") {
    throw new Error(
      "This product is already assigned to the warehouse.",
    );
  }

  if (error) {
    throw getWarehouseDatabaseError(error);
  }
}

async function requireActiveWarehouse(
  warehouseId: string,
) {
  if (!isUuid(warehouseId)) {
    throw new Error(
      "Invalid warehouse identifier.",
    );
  }

  const warehouse =
    await getWarehouseDetails(warehouseId);

  if (!warehouse) {
    throw new Error(
      "Warehouse not found or unavailable.",
    );
  }

  if (warehouse.status !== "active") {
    throw new Error(
      "Archived warehouses cannot be modified.",
    );
  }

  return warehouse;
}

async function requireWarehouseProductAssignment(
  warehouseId: string,
  assignmentId: string,
): Promise<AssignedWarehouseProduct> {
  if (!isUuid(assignmentId)) {
    throw new Error(
      "Invalid product assignment identifier.",
    );
  }

  await requireActiveWarehouse(warehouseId);

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("warehouse_inventory_products")
    .select(`
      *,
      product:inventory_products!warehouse_inventory_products_product_id_fkey(
        ${PRODUCT_SELECT}
      )
    `)
    .eq("warehouse_id", warehouseId)
    .eq("id", assignmentId)
    .maybeSingle();

  if (error) {
    throw getWarehouseDatabaseError(error);
  }

  if (!data || !data.product) {
    throw new Error(
      "Warehouse product assignment not found.",
    );
  }

  return {
    ...data,
    product: data.product,
  };
}

export async function bulkAssignWarehouseProducts(
  input: BulkAssignWarehouseProductsInput,
): Promise<void> {
  await requireActiveWarehouse(
    input.warehouseId,
  );

  if (
    !Array.isArray(input.productIds) ||
    input.productIds.length === 0 ||
    input.productIds.length >
      MAX_BULK_PRODUCT_ASSIGNMENTS ||
    input.productIds.some(
      (productId) => !isUuid(productId),
    )
  ) {
    throw new Error(
      "Invalid product selection.",
    );
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("inventory_products")
    .select(PRODUCT_SELECT)
    .in("id", input.productIds)
    .eq("is_active", true);

  if (error) {
    throw getWarehouseDatabaseError(error);
  }

  const values =
    validateBulkAssignWarehouseProducts(
      input,
      data ?? [],
    );

  const result = await supabase.rpc(
    "warehouse_management_assign_products_batch",
    {
      p_warehouse_id: values.warehouseId,
      p_product_ids: values.productIds,
      p_minimum_stock_level:
        values.minimumStockLevel,
      p_par_level: values.parLevel,
    },
  );

  if (result.error?.code === "23505") {
    throw new Error(
      "One or more products are already assigned. Refresh the page and try again.",
    );
  }

  if (result.error) {
    throw getWarehouseDatabaseError(
      result.error,
    );
  }
}

export async function updateWarehouseProduct(
  input: UpdateWarehouseProductInput,
): Promise<void> {
  const assignment =
    await requireWarehouseProductAssignment(
      input.warehouseId,
      input.assignmentId,
    );

  const values =
    validateUpdateWarehouseProduct(
      input,
      assignment.product,
    );

  const supabase = await createClient();

  const { error } = await supabase.rpc(
    "warehouse_management_update_product",
    {
      p_warehouse_id: values.warehouseId,
      p_assignment_id: values.assignmentId,
      p_minimum_stock_level:
        values.minimumStockLevel,
      p_par_level: values.parLevel,
      p_display_order: values.displayOrder,
    },
  );

  if (error) {
    throw getWarehouseDatabaseError(error);
  }
}

export async function executeWarehouseProductOperation(
  input: WarehouseProductOperation,
): Promise<void> {
  const operation =
    validateWarehouseProductOperation(input);

  const assignment =
    await requireWarehouseProductAssignment(
      operation.warehouseId,
      operation.assignmentId,
    );

  const supabase = await createClient();

  switch (operation.type) {
    case "activate":
    case "deactivate": {
      const isActive =
        operation.type === "activate";

      if (
        isActive &&
        !assignment.product.is_active
      ) {
        throw new Error(
          "The catalog product must be active before this assignment can be activated.",
        );
      }

      const { error } = await supabase.rpc(
        "warehouse_management_set_product_active",
        {
          p_warehouse_id:
            operation.warehouseId,

          p_assignment_id:
            operation.assignmentId,

          p_is_active: isActive,

          p_reason: operation.reason,

          p_confirm_physical_stock_empty:
            operation.type === "deactivate"
              ? operation.confirmPhysicalStockEmpty
              : false,
        },
      );

      if (error) {
        throw getWarehouseDatabaseError(error);
      }

      return;
    }

    case "remove": {
      if (assignment.is_active) {
        throw new Error(
          "Deactivate the product assignment before removing it.",
        );
      }

      const { error } = await supabase.rpc(
        "warehouse_management_remove_product",
        {
          p_warehouse_id:
            operation.warehouseId,

          p_assignment_id:
            operation.assignmentId,

          p_reason: operation.reason,

          p_confirm_physical_stock_empty:
            operation.confirmPhysicalStockEmpty,
        },
      );

      if (error) {
        throw getWarehouseDatabaseError(error);
      }

      return;
    }
  }
}