"use server";

import { revalidatePath } from "next/cache";

import { WAREHOUSES_PATH } from "@/lib/inventory/warehouses/warehouse.constants";

import {
  getWarehouseStockInitializationPreview,
  initializeWarehouseStock,
  recordWarehouseSupplierReceipt,
  resolveWarehouseSupplierReceipt,
} from "@/lib/inventory/warehouses/warehouse-stock.service";

import type {
  InitializeWarehouseStockInput,
  RecordWarehouseSupplierReceiptInput,
  WarehouseStockActionResult,
  WarehouseStockInitializationPreviewResult,
  ResolveWarehouseSupplierReceiptInput,
  WarehouseSupplierReceiptResolutionResult,
} from "@/lib/inventory/warehouses/warehouse-stock.types";

// ============================================================
// Shared cache revalidation
// ============================================================

function revalidateWarehouseStock(warehouseId: string): void {
  revalidatePath(WAREHOUSES_PATH);

  revalidatePath(`${WAREHOUSES_PATH}/${warehouseId}`);
}

// ============================================================
// Load opening stock initialization preview
// ============================================================

export async function getWarehouseStockInitializationPreviewAction(
  warehouseId: string,
): Promise<WarehouseStockInitializationPreviewResult> {
  try {
    const preview = await getWarehouseStockInitializationPreview(warehouseId);

    return {
      success: true,
      preview,
    };
  } catch (error) {
    return {
      success: false,

      error:
        error instanceof Error
          ? error.message
          : "Unable to load the stock initialization preview.",
    };
  }
}

// ============================================================
// Confirm opening stock initialization
// ============================================================

export async function initializeWarehouseStockAction(
  input: InitializeWarehouseStockInput,
): Promise<WarehouseStockActionResult> {
  let initializationId: string;

  try {
    initializationId = await initializeWarehouseStock(input);
  } catch (error) {
    return {
      success: false,

      error:
        error instanceof Error
          ? error.message
          : "Unable to initialize warehouse stock.",
    };
  }

  revalidateWarehouseStock(input.warehouseId);

  return {
    success: true,
    id: initializationId,
  };
}

// ============================================================
// Record supplier receipt
// ============================================================

export async function recordWarehouseSupplierReceiptAction(
  input: RecordWarehouseSupplierReceiptInput,
): Promise<WarehouseStockActionResult> {
  let receiptId: string;

  try {
    receiptId = await recordWarehouseSupplierReceipt(input);
  } catch (error) {
    return {
      success: false,

      error:
        error instanceof Error
          ? error.message
          : "Unable to record the supplier receipt.",
    };
  }

  revalidateWarehouseStock(input.warehouseId);

  return {
    success: true,
    id: receiptId,
  };
}

// ============================================================
// Resolve pending supplier receipt
// ============================================================

export async function resolveWarehouseSupplierReceiptAction(
  input: ResolveWarehouseSupplierReceiptInput,
): Promise<WarehouseSupplierReceiptResolutionResult> {
  try {
    const resolution =
      await resolveWarehouseSupplierReceipt(input);

    revalidateWarehouseStock(input.warehouseId);

    return {
      success: true,
      resolution,
    };
  } catch (error) {
    return {
      success: false,

      error:
        error instanceof Error
          ? error.message
          : "Unable to resolve the pending supplier receipt.",
    };
  }
}
