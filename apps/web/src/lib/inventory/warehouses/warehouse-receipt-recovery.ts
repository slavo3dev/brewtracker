import type { RecordWarehouseSupplierReceiptInput } from "./warehouse-stock.types";

import { isWarehouseReceiptPackagingSnapshot } from "./warehouse-receipt-packaging";

import { withWarehouseTransactionLock } from "./warehouse-transaction-lock";

import {
  getWarehouseReceiptStorageKey,
  hasPendingWarehouseTransaction,
} from "./warehouse-transaction-storage";

// ============================================================
// Load pending supplier receipt
// ============================================================

export function loadPendingWarehouseReceipt(
  userId: string,
  warehouseId: string,
): RecordWarehouseSupplierReceiptInput | null {
  const key = getWarehouseReceiptStorageKey(userId, warehouseId);

  const raw = window.localStorage.getItem(key);

  if (raw === null) {
    return null;
  }

  const request = JSON.parse(raw) as RecordWarehouseSupplierReceiptInput;

  if (
    !request ||
    request.warehouseId !== warehouseId ||
    typeof request.idempotencyKey !== "string" ||
    typeof request.supplierName !== "string" ||
    typeof request.deliveryReference !== "string" ||
    typeof request.receivedAt !== "string" ||
    typeof request.notes !== "string" ||
    !Array.isArray(request.items) ||
    request.items.length === 0 ||
    !request.items.every(
      (item) =>
        item &&
        typeof item.productId === "string" &&
        typeof item.issueQuantity === "string" &&
        typeof item.looseQuantity === "string" &&
        (item.expectedPackaging === undefined ||
          isWarehouseReceiptPackagingSnapshot(item.expectedPackaging)),
    )
  ) {
    throw new Error(
      "The saved supplier receipt is invalid. " +
        "Contact your administrator before recording another receipt.",
    );
  }

  return request;
}

// ============================================================
// Save pending supplier receipt
// ============================================================

export async function savePendingWarehouseReceipt(
  userId: string,
  request: RecordWarehouseSupplierReceiptInput,
): Promise<void> {
  const warehouseId = request.warehouseId;

  const key = getWarehouseReceiptStorageKey(userId, warehouseId);

  const serializedRequest = JSON.stringify(request);

  await withWarehouseTransactionLock(userId, warehouseId, () => {
    const existing = loadPendingWarehouseReceipt(userId, warehouseId);

    if (existing) {
      if (JSON.stringify(existing) !== serializedRequest) {
        throw new Error(
          "An unresolved supplier receipt already exists for this warehouse.",
        );
      }

      return;
    }

    if (hasPendingWarehouseTransaction(userId, warehouseId)) {
      throw new Error(
        "An unresolved warehouse transaction exists. " +
          "Resolve it before recording another supplier receipt.",
      );
    }

    window.localStorage.setItem(key, serializedRequest);
  });
}

// ============================================================
// Clear resolved supplier receipt
// ============================================================

export async function clearPendingWarehouseReceipt(
  userId: string,
  warehouseId: string,
  idempotencyKey: string,
): Promise<void> {
  const key = getWarehouseReceiptStorageKey(userId, warehouseId);

  await withWarehouseTransactionLock(userId, warehouseId, () => {
    const existing = loadPendingWarehouseReceipt(userId, warehouseId);

    if (!existing) {
      return;
    }

    if (existing.idempotencyKey !== idempotencyKey) {
      throw new Error("The pending supplier receipt has changed.");
    }

    window.localStorage.removeItem(key);
  });
}
