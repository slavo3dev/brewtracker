import type { PendingWarehouseReconciliationTransaction } from "./warehouse-reconciliation.types";

import { validateWarehouseStockUuid } from "./warehouse-stock.validation";

import { WAREHOUSE_ADJUSTMENT_TYPES } from "./warehouse-reconciliation.constants";

import { validateWarehouseReconciliationSnapshot } from "./warehouse-reconciliation.validation";

import { isWarehouseReceiptPackagingSnapshot } from "./warehouse-receipt-packaging";

import { withWarehouseTransactionLock } from "./warehouse-transaction-lock";

import {
  getWarehouseTransactionStorageKey,
  hasPendingWarehouseReceipt,
} from "./warehouse-transaction-storage";

// ============================================================
// Stored request validation
// ============================================================

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePendingTransaction(
  value: unknown,
  warehouseId: string,
): PendingWarehouseReconciliationTransaction {
  const invalidRequest = () =>
    new Error(
      "The saved warehouse transaction is invalid. " +
        "Contact an administrator before starting another transaction.",
    );

  if (!isRecord(value) || !isRecord(value.request)) {
    throw invalidRequest();
  }

  const request = value.request;

  if (
    request.warehouseId !== warehouseId ||
    typeof request.idempotencyKey !== "string"
  ) {
    throw invalidRequest();
  }

  validateWarehouseStockUuid(request.idempotencyKey, "Idempotency key");

  // Physical reconciliation

  if (value.type === "reconciliation") {
    if (
      typeof request.snapshotToken !== "string" ||
      typeof request.notes !== "string" ||
      !Array.isArray(request.items) ||
      request.items.length === 0
    ) {
      throw invalidRequest();
    }

    validateWarehouseReconciliationSnapshot(request.snapshotToken);

    const seenProducts = new Set<string>();

    for (const item of request.items) {
      if (
        !isRecord(item) ||
        typeof item.productId !== "string" ||
        typeof item.countedQuantity !== "string" ||
        !item.countedQuantity.trim() ||
        typeof item.reason !== "string"
      ) {
        throw invalidRequest();
      }

      validateWarehouseStockUuid(item.productId, "Product");

      const productId = item.productId.toLowerCase();

      if (seenProducts.has(productId)) {
        throw invalidRequest();
      }

      seenProducts.add(productId);
    }

    return value as PendingWarehouseReconciliationTransaction;
  }

  // Manual adjustment or write-off

  if (value.type === "adjustment") {
    if (
      typeof request.productId !== "string" ||
      typeof request.adjustmentType !== "string" ||
      !WAREHOUSE_ADJUSTMENT_TYPES.some(
        (type) => type === request.adjustmentType,
      ) ||
      typeof request.quantity !== "string" ||
      !request.quantity.trim() ||
      typeof request.expectedBalance !== "number" ||
      !Number.isFinite(request.expectedBalance) ||
      request.expectedBalance < 0 ||
      typeof request.reason !== "string" ||
      !request.reason.trim() ||
      !isWarehouseReceiptPackagingSnapshot(request.expectedPackaging)
    ) {
      throw invalidRequest();
    }

    validateWarehouseStockUuid(request.productId, "Product");

    return value as PendingWarehouseReconciliationTransaction;
  }

  throw invalidRequest();
}

// ============================================================
// Load pending transaction
// ============================================================

export function loadPendingWarehouseTransaction(
  userId: string,
  warehouseId: string,
): PendingWarehouseReconciliationTransaction | null {
  const key = getWarehouseTransactionStorageKey(userId, warehouseId);

  const storedValue = window.localStorage.getItem(key);

  if (storedValue === null) {
    return null;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(storedValue);
  } catch {
    throw new Error("Unable to read the saved warehouse transaction.");
  }

  return parsePendingTransaction(parsed, warehouseId);
}

// ============================================================
// Save pending transaction before submission
// ============================================================

export async function savePendingWarehouseTransaction(
  userId: string,
  warehouseId: string,
  transaction: PendingWarehouseReconciliationTransaction,
): Promise<void> {
  const key = getWarehouseTransactionStorageKey(userId, warehouseId);

  parsePendingTransaction(transaction, warehouseId);

  const serializedTransaction = JSON.stringify(transaction);

  await withWarehouseTransactionLock(userId, warehouseId, () => {
    const existing = loadPendingWarehouseTransaction(userId, warehouseId);

    if (existing) {
      if (JSON.stringify(existing) !== serializedTransaction) {
        throw new Error(
          "Another warehouse transaction is awaiting confirmation. " +
            "Resolve it before starting a new transaction.",
        );
      }

      return;
    }

    if (hasPendingWarehouseReceipt(userId, warehouseId)) {
      throw new Error(
        "An unresolved supplier receipt exists for this warehouse. " +
          "Resolve it before starting another transaction.",
      );
    }

    window.localStorage.setItem(key, serializedTransaction);
  });
}

// ============================================================
// Clear successfully resolved transaction
// ============================================================

export async function clearPendingWarehouseTransaction(
  userId: string,
  warehouseId: string,
  idempotencyKey: string,
): Promise<void> {
  const key = getWarehouseTransactionStorageKey(userId, warehouseId);

  validateWarehouseStockUuid(idempotencyKey, "Idempotency key");

  await withWarehouseTransactionLock(userId, warehouseId, () => {
    const existing = loadPendingWarehouseTransaction(userId, warehouseId);

    if (!existing) {
      return;
    }

    if (existing.request.idempotencyKey !== idempotencyKey) {
      throw new Error("The pending warehouse transaction has changed.");
    }

    window.localStorage.removeItem(key);
  });
}
