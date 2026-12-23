"use server";

import { revalidatePath } from "next/cache";

import {
  WAREHOUSES_PATH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import {
  getWarehouseReconciliationPreview,
  confirmWarehouseReconciliation,
  recordWarehouseAdjustment,
  getWarehouseReconciliationDetails,
  resolveWarehouseReconciliationTransaction,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.service";

import type {
  ConfirmWarehouseReconciliationInput,
  RecordWarehouseAdjustmentInput,
  WarehouseReconciliationActionResult,
  WarehouseReconciliationPreviewResult,
  WarehouseReconciliationDetailsResult,
  ResolveWarehouseReconciliationTransactionInput,
  WarehouseReconciliationTransactionResolution,
  WarehouseReconciliationTransactionResolutionResult,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.types";

// ============================================================
// Cache revalidation
// ============================================================

function revalidateWarehouseReconciliation(
  warehouseId: string,
): void {
  revalidatePath(WAREHOUSES_PATH);

  revalidatePath(
    `${WAREHOUSES_PATH}/${warehouseId}`,
  );
}

function getActionError(
  error: unknown,
  fallback: string,
): string {
  return error instanceof Error
    ? error.message
    : fallback;
}

// ============================================================
// Load reconciliation preview
// ============================================================

export async function getWarehouseReconciliationPreviewAction(
  warehouseId: string,
): Promise<WarehouseReconciliationPreviewResult> {
  try {
    const preview =
      await getWarehouseReconciliationPreview(
        warehouseId,
      );

    return {
      success: true,
      preview,
    };
  } catch (error) {
    return {
      success: false,

      error: getActionError(
        error,
        "Unable to load the reconciliation preview.",
      ),
    };
  }
}

// ============================================================
// Confirm physical reconciliation
// ============================================================

export async function confirmWarehouseReconciliationAction(
  input: ConfirmWarehouseReconciliationInput,
): Promise<WarehouseReconciliationActionResult> {
  let reconciliationId: string;

  try {
    reconciliationId =
      await confirmWarehouseReconciliation(input);
  } catch (error) {
    return {
      success: false,

      error: getActionError(
        error,
        "Unable to confirm warehouse reconciliation.",
      ),
    };
  }

  revalidateWarehouseReconciliation(
    input.warehouseId,
  );

  return {
    success: true,
    id: reconciliationId,
  };
}

// ============================================================
// Record manual adjustment or write-off
// ============================================================

export async function recordWarehouseAdjustmentAction(
  input: RecordWarehouseAdjustmentInput,
): Promise<WarehouseReconciliationActionResult> {
  let adjustmentId: string;

  try {
    adjustmentId =
      await recordWarehouseAdjustment(input);
  } catch (error) {
    return {
      success: false,

      error: getActionError(
        error,
        "Unable to record the warehouse adjustment.",
      ),
    };
  }

  revalidateWarehouseReconciliation(
    input.warehouseId,
  );

  return {
    success: true,
    id: adjustmentId,
  };
}

// ============================================================
// Load reconciliation details
// ============================================================

export async function getWarehouseReconciliationDetailsAction(
  warehouseId: string,
  reconciliationId: string,
): Promise<WarehouseReconciliationDetailsResult> {
  try {
    const details =
      await getWarehouseReconciliationDetails(
        warehouseId,
        reconciliationId,
      );

    return {
      success: true,
      details,
    };
  } catch (error) {
    return {
      success: false,

      error: getActionError(
        error,
        "Unable to load reconciliation details.",
      ),
    };
  }
}

// ============================================================
// Resolve pending warehouse transaction
// ============================================================

export async function resolveWarehouseReconciliationTransactionAction(
  input: ResolveWarehouseReconciliationTransactionInput,
): Promise<WarehouseReconciliationTransactionResolutionResult> {
  let resolution: WarehouseReconciliationTransactionResolution;

  try {
    resolution =
      await resolveWarehouseReconciliationTransaction(
        input,
      );
  } catch (error) {
    return {
      success: false,

      error: getActionError(
        error,
        "Unable to resolve the pending warehouse transaction.",
      ),
    };
  }

  revalidateWarehouseReconciliation(
    input.warehouseId,
  );

  return {
    success: true,
    resolution,
  };
}