import "server-only";

import { createClient } from "@/lib/supabase/server";
import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";

import {
  getWarehouseStockDatabaseError,
  readObject,
  readString,
  readNullableString,
  readNumber,
  readArray,
  parseWarehouseStockInitializationProduct,
} from "./warehouse-stock.service";

import {
  validateWarehouseStockUuid,
  normalizeWarehouseStockNotes,
} from "./warehouse-stock.validation";

import {
  parseWarehouseStockQuantity,
} from "./warehouse-product.validation";

import {
  isWarehouseReceiptPackagingSnapshot,
} from "./warehouse-receipt-packaging";

import {
  WAREHOUSE_ADJUSTMENT_TYPES,
} from "./warehouse-reconciliation.constants";

import {
  validateWarehouseReconciliationSnapshot,
  normalizeWarehouseReconciliationReason,
  calculateWarehouseAdjustment,
} from "./warehouse-reconciliation.validation";

import type {
  ConfirmWarehouseReconciliationInput,
  RecordWarehouseAdjustmentInput,
  WarehouseReconciliationPreview,
  WarehouseReconciliationRpcItem,
  WarehouseReconciliationDetails,
  WarehouseReconciliationDetailItem,
  ResolveWarehouseReconciliationTransactionInput,
  WarehouseReconciliationTransactionResolution,
} from "./warehouse-reconciliation.types";

// ============================================================
// Response parsing
// ============================================================

function parseTransactionId(value: unknown): string {
  const id = readString(value);

  validateWarehouseStockUuid(id, "Transaction");

  return id;
}

function parseReconciliationPreview(
  value: unknown,
): WarehouseReconciliationPreview {
  const preview = readObject(value);

  const snapshotToken = readString(
    preview.snapshot_token,
  );

  validateWarehouseReconciliationSnapshot(
    snapshotToken,
  );

  return {
    warehouse_id: readString(preview.warehouse_id),

    warehouse_name: readString(preview.warehouse_name),

    initialized_at: readString(preview.initialized_at),

    snapshot_token: snapshotToken,

    products: readArray(preview.products).map(
      parseWarehouseStockInitializationProduct,
    ),
  };
}

function parseReconciliationDetailItem(
  value: unknown,
): WarehouseReconciliationDetailItem {
  const item = readObject(value);

  return {
    id: readString(item.id),

    product_id: readString(item.product_id),

    product_name: readString(item.product_name),

    sku: readNullableString(item.sku),

    expected_quantity: readNumber(
      item.expected_quantity,
    ),

    counted_quantity: readNumber(
      item.counted_quantity,
    ),

    adjustment_quantity: readNumber(
      item.adjustment_quantity,
    ),

    reason: readNullableString(item.reason),

    base_unit_snapshot: readString(
      item.base_unit_snapshot,
    ),

    movement_id: readNullableString(
      item.movement_id,
    ),
  };
}

function parseReconciliationDetails(
  value: unknown,
): WarehouseReconciliationDetails {
  const details = readObject(value);

  return {
    id: readString(details.id),

    warehouse_id: readString(details.warehouse_id),

    confirmed_by: readString(details.confirmed_by),

    confirmed_by_name: readNullableString(
      details.confirmed_by_name,
    ),

    confirmed_at: readString(details.confirmed_at),

    notes: readNullableString(details.notes),

    items: readArray(details.items).map(
      parseReconciliationDetailItem,
    ),
  };
}

// ============================================================
// Load reconciliation preview
// ============================================================

export async function getWarehouseReconciliationPreview(
  warehouseId: string,
): Promise<WarehouseReconciliationPreview> {
  await requireInventoryManager();

  validateWarehouseStockUuid(
    warehouseId,
    "Warehouse",
  );

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_get_reconciliation_preview",
    {
      p_warehouse_id: warehouseId,
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseReconciliationPreview(data);
}

// ============================================================
// Confirm physical reconciliation
// ============================================================

export async function confirmWarehouseReconciliation(
  input: ConfirmWarehouseReconciliationInput,
): Promise<string> {
  await requireInventoryManager();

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

  const notes = normalizeWarehouseStockNotes(
    input.notes,
  );

  if (
    !Array.isArray(input.items) ||
    input.items.length === 0
  ) {
    throw new Error(
      "At least one physical stock count is required.",
    );
  }

  const seenProducts = new Set<string>();

  const items: WarehouseReconciliationRpcItem[] =
    input.items.map((item) => {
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

      if (!item.countedQuantity.trim()) {
        throw new Error(
          "Every product requires an explicit physical count.",
        );
      }

      const countedQuantity =
        parseWarehouseStockQuantity(
          item.countedQuantity,
          "Physical count",
          true,
        );

      const reason =
        normalizeWarehouseReconciliationReason(
          item.reason,
          false,
        );

      return {
        product_id: productId,
        counted_quantity: countedQuantity,
        reason,
      };
    });

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_confirm_reconciliation",
    {
      p_warehouse_id: input.warehouseId,

      p_idempotency_key: input.idempotencyKey,

      p_snapshot_token: input.snapshotToken,

      p_items: items,

      ...(notes !== null
        ? { p_notes: notes }
        : {}),
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseTransactionId(data);
}

// ============================================================
// Record manual adjustment or write-off
// ============================================================

export async function recordWarehouseAdjustment(
  input: RecordWarehouseAdjustmentInput,
): Promise<string> {
  await requireInventoryManager();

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

  if (
    !WAREHOUSE_ADJUSTMENT_TYPES.includes(
      input.adjustmentType,
    )
  ) {
    throw new Error(
      "Invalid warehouse adjustment type.",
    );
  }

  if (
    !Number.isFinite(input.expectedBalance) ||
    input.expectedBalance < 0
  ) {
    throw new Error(
      "A valid expected stock balance is required.",
    );
  }

  if (
    !isWarehouseReceiptPackagingSnapshot(
      input.expectedPackaging,
    )
  ) {
    throw new Error(
      "Invalid product packaging configuration.",
    );
  }

  const quantity = parseWarehouseStockQuantity(
    input.quantity,
    "Adjustment quantity",
    input.expectedPackaging.allows_partial_base_unit,
  );

  calculateWarehouseAdjustment(
    input.expectedBalance,
    quantity,
    input.adjustmentType,
  );

  const reason =
    normalizeWarehouseReconciliationReason(
      input.reason,
      true,
    );

  if (reason === null) {
    throw new Error(
      "An adjustment reason is required.",
    );
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_record_adjustment",
    {
      p_warehouse_id: input.warehouseId,

      p_idempotency_key: input.idempotencyKey,

      p_product_id: input.productId,

      p_adjustment_type: input.adjustmentType,

      p_quantity: quantity,

      p_expected_balance: input.expectedBalance,

      p_reason: reason,

      p_expected_packaging: input.expectedPackaging,
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseTransactionId(data);
}

// ============================================================
// Load historical reconciliation details
// ============================================================

export async function getWarehouseReconciliationDetails(
  warehouseId: string,
  reconciliationId: string,
): Promise<WarehouseReconciliationDetails> {
  await requireInventoryManager();

  validateWarehouseStockUuid(
    warehouseId,
    "Warehouse",
  );

  validateWarehouseStockUuid(
    reconciliationId,
    "Reconciliation",
  );

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_get_reconciliation_details",
    {
      p_warehouse_id: warehouseId,

      p_reconciliation_id: reconciliationId,
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseReconciliationDetails(data);
}

// ============================================================
// Resolve pending reconciliation or adjustment
// ============================================================

export async function resolveWarehouseReconciliationTransaction(
  input: ResolveWarehouseReconciliationTransactionInput,
): Promise<WarehouseReconciliationTransactionResolution> {
  await requireInventoryManager();

  validateWarehouseStockUuid(
    input.warehouseId,
    "Warehouse",
  );

  validateWarehouseStockUuid(
    input.idempotencyKey,
    "Idempotency key",
  );

  if (
    input.transactionType !== "reconciliation" &&
    input.transactionType !== "adjustment"
  ) {
    throw new Error(
      "Invalid warehouse transaction type.",
    );
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_resolve_reconciliation_transaction",
    {
      p_warehouse_id: input.warehouseId,

      p_idempotency_key: input.idempotencyKey,

      p_transaction_type: input.transactionType,
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  const resolution = readObject(data);

  if (resolution.status === "recorded") {
    return {
      status: "recorded",

      id: parseTransactionId(resolution.id),
    };
  }

  if (
    resolution.status === "cancelled" &&
    resolution.id === null
  ) {
    return {
      status: "cancelled",

      id: null,
    };
  }

  throw new Error(
    "Invalid warehouse transaction resolution response.",
  );
}