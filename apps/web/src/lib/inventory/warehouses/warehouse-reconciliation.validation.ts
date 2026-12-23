import {
  parseWarehouseStockQuantity,
} from "./warehouse-product.validation";

import {
  validateWarehouseStockUuid,
  normalizeWarehouseStockText,
  normalizeWarehouseStockNotes,
} from "./warehouse-stock.validation";

import {
  isWarehouseReceiptPackagingSnapshot,
  warehouseReceiptPackagingMatches,
} from "./warehouse-receipt-packaging";

import {
  WAREHOUSE_ADJUSTMENT_TYPES,
  WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH,
} from "./warehouse-reconciliation.constants";

import type {
  ConfirmWarehouseReconciliationInput,
  RecordWarehouseAdjustmentInput,
  WarehouseReconciliationPreview,
  WarehouseReconciliationRpcItem,
  WarehouseReconciliationCalculation,
  WarehouseAdjustmentCalculation,
} from "./warehouse-reconciliation.types";

import type {
  WarehouseStockProduct,
} from "./warehouse-stock.types";

// ============================================================
// Quantity calculations
// ============================================================

function toScaledQuantity(quantity: number): number {
  const scaled = Math.round(quantity * 1000);

  if (
    !Number.isFinite(quantity) ||
    !Number.isSafeInteger(scaled)
  ) {
    throw new Error("Invalid warehouse stock quantity.");
  }

  return scaled;
}

export function calculateWarehouseReconciliation(
  expectedQuantity: number,
  countedQuantity: number,
): WarehouseReconciliationCalculation {
  if (expectedQuantity < 0 || countedQuantity < 0) {
    throw new Error("Stock quantities cannot be negative.");
  }

  const adjustmentQuantity =
    (
      toScaledQuantity(countedQuantity) -
      toScaledQuantity(expectedQuantity)
    ) / 1000;

  return {
    expectedQuantity,
    countedQuantity,
    adjustmentQuantity,
    hasDiscrepancy: adjustmentQuantity !== 0,
  };
}

// ============================================================
// Snapshot validation
// ============================================================

export function validateWarehouseReconciliationSnapshot(
  snapshotToken: string,
): void {
  if (!/^[a-f0-9]{32}$/i.test(snapshotToken)) {
    throw new Error(
      "Invalid reconciliation snapshot. Refresh the physical count.",
    );
  }
}

// ============================================================
// Reason validation
// ============================================================

export function normalizeWarehouseReconciliationReason(
  reason: string,
  required: boolean,
): string | null {
  return normalizeWarehouseStockText(
    reason,
    "Reason",
    WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH,
    required,
  );
}

// ============================================================
// Validate reconciliation against reviewed preview
// ============================================================

export function validateWarehouseReconciliationInput(
  input: ConfirmWarehouseReconciliationInput,
  preview: WarehouseReconciliationPreview,
): WarehouseReconciliationRpcItem[] {
  validateWarehouseStockUuid(
    input.warehouseId,
    "Warehouse",
  );

  validateWarehouseStockUuid(
    input.idempotencyKey,
    "Idempotency key",
  );

  validateWarehouseReconciliationSnapshot(
    input.snapshotToken,
  );

  normalizeWarehouseStockNotes(input.notes);

  if (
    input.warehouseId !== preview.warehouse_id ||
    input.snapshotToken !== preview.snapshot_token
  ) {
    throw new Error(
      "The reconciliation preview has changed.",
    );
  }

  if (
    input.items.length === 0 ||
    input.items.length !== preview.products.length
  ) {
    throw new Error(
      "Every accountable warehouse product must be counted.",
    );
  }

  const seenProducts = new Set<string>();

  const products = new Map(
    preview.products.map((product) => [
      product.product_id.toLowerCase(),
      product,
    ]),
  );

  return input.items.map((item) => {
    validateWarehouseStockUuid(
      item.productId,
      "Product",
    );

    const productId = item.productId.toLowerCase();

    if (seenProducts.has(productId)) {
      throw new Error(
        "Duplicate reconciliation products are not allowed.",
      );
    }

    seenProducts.add(productId);

    const product = products.get(productId);

    if (!product) {
      throw new Error(
        "An unexpected reconciliation product was submitted.",
      );
    }

    if (!item.countedQuantity.trim()) {
      throw new Error(
        `Enter a physical count for ${product.product_name}.`,
      );
    }

    const countedQuantity = parseWarehouseStockQuantity(
      item.countedQuantity,
      product.product_name,
      product.allows_partial_base_unit,
    );

    const calculation = calculateWarehouseReconciliation(
      product.ledger_balance,
      countedQuantity,
    );

    const reason = normalizeWarehouseReconciliationReason(
      item.reason,
      calculation.hasDiscrepancy,
    );

    return {
      product_id: product.product_id,
      counted_quantity: countedQuantity,
      reason,
    };
  });
}

// ============================================================
// Manual adjustment calculation
// ============================================================

export function calculateWarehouseAdjustment(
  previousBalance: number,
  quantity: number,
  adjustmentType: RecordWarehouseAdjustmentInput["adjustmentType"],
): WarehouseAdjustmentCalculation {
  if (
    !WAREHOUSE_ADJUSTMENT_TYPES.includes(adjustmentType)
  ) {
    throw new Error("Invalid warehouse adjustment type.");
  }

  if (
    previousBalance < 0 ||
    quantity <= 0
  ) {
    throw new Error(
      "Adjustment quantity must be positive.",
    );
  }

  const signedQuantity =
    adjustmentType === "positive_adjustment"
      ? toScaledQuantity(quantity)
      : -toScaledQuantity(quantity);

  const resultingBalance =
    (
      toScaledQuantity(previousBalance) +
      signedQuantity
    ) / 1000;

  if (resultingBalance < 0) {
    throw new Error(
      "Adjustment exceeds available warehouse stock.",
    );
  }

  return {
    previousBalance,
    adjustmentQuantity: signedQuantity / 1000,
    resultingBalance,
  };
}

// ============================================================
// Validate adjustment against reviewed product
// ============================================================

export function validateWarehouseAdjustmentInput(
  input: RecordWarehouseAdjustmentInput,
  product: WarehouseStockProduct,
): WarehouseAdjustmentCalculation {
  validateWarehouseStockUuid(
    input.warehouseId,
    "Warehouse",
  );

  validateWarehouseStockUuid(
    input.idempotencyKey,
    "Idempotency key",
  );

  validateWarehouseStockUuid(
    input.productId,
    "Product",
  );

  if (input.productId !== product.product_id) {
    throw new Error("Invalid adjustment product.");
  }

  if (
    !WAREHOUSE_ADJUSTMENT_TYPES.includes(
      input.adjustmentType,
    )
  ) {
    throw new Error("Invalid adjustment type.");
  }

  if (
    input.adjustmentType === "positive_adjustment" &&
    (
      !product.product_is_active ||
      !product.assignment_is_active ||
      !product.assignment_id
    )
  ) {
    throw new Error(
      "Positive adjustments require an active assigned product.",
    );
  }

  if (
    product.on_hand_quantity === null ||
    input.expectedBalance !== product.on_hand_quantity
  ) {
    throw new Error(
      "Warehouse stock changed. Refresh the current balance.",
    );
  }

  if (
    !isWarehouseReceiptPackagingSnapshot(
      input.expectedPackaging,
    ) ||
    !warehouseReceiptPackagingMatches(
      input.expectedPackaging,
      product,
    )
  ) {
    throw new Error(
      "Product packaging changed. Refresh the stock data.",
    );
  }

  normalizeWarehouseReconciliationReason(
    input.reason,
    true,
  );

  const quantity = parseWarehouseStockQuantity(
    input.quantity,
    "Adjustment quantity",
    product.allows_partial_base_unit,
  );

  return calculateWarehouseAdjustment(
    input.expectedBalance,
    quantity,
    input.adjustmentType,
  );
}