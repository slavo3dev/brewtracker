"use server";

import { revalidatePath } from "next/cache";

import {
  WAREHOUSES_PATH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import {
  assignWarehouseProduct,
  bulkAssignWarehouseProducts,
  updateWarehouseProduct,
  executeWarehouseProductOperation,
} from "@/lib/inventory/warehouses/warehouse-product.service";

import type {
  WarehouseActionResult,
} from "@/lib/inventory/warehouses/warehouse.types";

import type {
  AssignWarehouseProductInput,
  BulkAssignWarehouseProductsInput,
  UpdateWarehouseProductInput,
  WarehouseProductOperation,
} from "@/lib/inventory/warehouses/warehouse-product.types";

export async function assignWarehouseProductAction(
  input: AssignWarehouseProductInput,
): Promise<WarehouseActionResult> {
  try {
    await assignWarehouseProduct(input);
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to assign product.",
    };
  }

  revalidatePath(WAREHOUSES_PATH);

  revalidatePath(
    `${WAREHOUSES_PATH}/${input.warehouseId}`,
  );

  return {
    success: true,
  };
}

function revalidateWarehouseProducts(
  warehouseId: string,
) {
  revalidatePath(WAREHOUSES_PATH);

  revalidatePath(
    `${WAREHOUSES_PATH}/${warehouseId}`,
  );
}

export async function bulkAssignWarehouseProductsAction(
  input: BulkAssignWarehouseProductsInput,
): Promise<WarehouseActionResult> {
  try {
    await bulkAssignWarehouseProducts(input);
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to assign products.",
    };
  }

  revalidateWarehouseProducts(
    input.warehouseId,
  );

  return { success: true };
}

export async function updateWarehouseProductAction(
  input: UpdateWarehouseProductInput,
): Promise<WarehouseActionResult> {
  try {
    await updateWarehouseProduct(input);
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to update product configuration.",
    };
  }

  revalidateWarehouseProducts(
    input.warehouseId,
  );

  return { success: true };
}

export async function warehouseProductOperationAction(
  input: WarehouseProductOperation,
): Promise<WarehouseActionResult> {
  try {
    await executeWarehouseProductOperation(input);
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to complete product operation.",
    };
  }

  revalidateWarehouseProducts(
    input.warehouseId,
  );

  return { success: true };
}