"use server";

import { revalidatePath } from "next/cache";

import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";
import {
  recordWarehouseTransfer,
  type RecordWarehouseTransferInput,
} from "@/lib/inventory/inventory-service";

import { getWarehouseStockOverview } from "@/lib/inventory/warehouses/warehouse-stock.service";

import type { WarehouseStockOverview } from "@/lib/inventory/warehouses/warehouse-stock.types";

import { WAREHOUSES_PATH } from "@/lib/inventory/warehouses/warehouse.constants";

import {
  DriverTransferStockError,
  getDriverTransferStock,
} from "@/lib/inventory/drivers/driver-transfer-stock.service";
import type { DriverTransferStockResult } from "@/lib/inventory/drivers/driver-transfer-stock.types";

export type WarehouseTransferActionResult = {
  movementIds: string[];
};

export async function recordWarehouseTransferAction(
  input: RecordWarehouseTransferInput,
): Promise<WarehouseTransferActionResult> {
  await requireInventoryManager();

  if (
    input.movementType !== "warehouse_issue" &&
    input.movementType !== "warehouse_return"
  ) {
    throw new Error("Invalid warehouse transfer type.");
  }

  if (!input.warehouseId) {
    throw new Error("Select a warehouse.");
  }

  if (!input.driverId) {
    throw new Error("Select a driver.");
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error("Add at least one product.");
  }

  const productIds = new Set<string>();

  for (const item of input.items) {
    if (!item.productId) {
      throw new Error("Select a product for every transfer item.");
    }

    if (productIds.has(item.productId)) {
      throw new Error("The same product cannot be added more than once.");
    }

    productIds.add(item.productId);

    if (!Number.isFinite(item.issueQuantity) || item.issueQuantity < 0) {
      throw new Error("Issue quantity must be zero or greater.");
    }

    if (!Number.isInteger(item.issueQuantity)) {
      throw new Error("Issue quantity must be a whole number.");
    }

    if (!Number.isFinite(item.looseQuantity) || item.looseQuantity < 0) {
      throw new Error("Loose quantity must be zero or greater.");
    }
  }

  const movementIds = await recordWarehouseTransfer(input);

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/inventory/transfers");
  revalidatePath("/dashboard/inventory/movements");
  revalidatePath(WAREHOUSES_PATH);
  revalidatePath(`${WAREHOUSES_PATH}/${input.warehouseId}`);

  return {
    movementIds,
  };
}

export async function getWarehouseTransferStockAction(
  warehouseId: string,
): Promise<
  | {
      success: true;
      data: WarehouseStockOverview;
    }
  | {
      success: false;
      error: string;
    }
> {
  try {
    const data = await getWarehouseStockOverview(warehouseId);

    return {
      success: true,
      data,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to load warehouse stock.",
    };
  }
}

export async function getDriverTransferStockAction(
  driverId: string,
): Promise<DriverTransferStockResult> {
  await requireInventoryManager();

  try {
    return { success: true, data: await getDriverTransferStock(driverId) };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof DriverTransferStockError
          ? error.message
          : "Unable to load driver inventory. Please try again.",
    };
  }
}
