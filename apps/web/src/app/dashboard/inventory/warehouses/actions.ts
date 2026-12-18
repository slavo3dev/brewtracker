"use server";

import { revalidatePath } from "next/cache";

import {
  createWarehouse,
  updateWarehouse,
  executeWarehouseOperation,
} from "@/lib/inventory/warehouses/warehouse.service";

import {
  WAREHOUSES_PATH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import type {
  WarehouseActionResult,
  WarehouseFormInput,
  UpdateWarehouseInput,
  WarehouseOperation,
} from "@/lib/inventory/warehouses/warehouse.types";

export async function createWarehouseAction(
  input: WarehouseFormInput,
): Promise<WarehouseActionResult> {
  try {
    await createWarehouse(input);
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to create warehouse.",
    };
  }

  revalidatePath(WAREHOUSES_PATH);

  return {
    success: true,
  };
}

export async function updateWarehouseAction(
  input: UpdateWarehouseInput,
): Promise<WarehouseActionResult> {
  try {
    await updateWarehouse(input);
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to update warehouse.",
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

export async function warehouseOperationAction(
  input: WarehouseOperation,
): Promise<WarehouseActionResult> {
  try {
    await executeWarehouseOperation(input);
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to complete warehouse operation.",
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