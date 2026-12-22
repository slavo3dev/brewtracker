import type {
  RecordWarehouseSupplierReceiptInput,
} from "./warehouse-stock.types";

import {
  isWarehouseReceiptPackagingSnapshot,
} from "./warehouse-receipt-packaging";

const STORAGE_PREFIX =
  "brewtracker:warehouse-supplier-receipt:v1";

function getStorageKey(
  userId: string,
  warehouseId: string,
): string {
  return `${STORAGE_PREFIX}:${userId}:${warehouseId}`;
}

export function loadPendingWarehouseReceipt(
  userId: string,
  warehouseId: string,
): RecordWarehouseSupplierReceiptInput | null {
  const raw = localStorage.getItem(
    getStorageKey(userId, warehouseId),
  );

  if (raw === null) {
    return null;
  }

  const request = JSON.parse(raw) as
    RecordWarehouseSupplierReceiptInput;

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
        (
          item.expectedPackaging === undefined ||
          isWarehouseReceiptPackagingSnapshot(
            item.expectedPackaging,
          )
        ),
    )
  ) {
    throw new Error(
      "The saved supplier receipt is invalid. Contact your administrator before recording another receipt.",
    );
  }

  return request;
}

export function savePendingWarehouseReceipt(
  userId: string,
  request: RecordWarehouseSupplierReceiptInput,
): void {
  const existing = loadPendingWarehouseReceipt(
    userId,
    request.warehouseId,
  );

  if (
    existing &&
    JSON.stringify(existing) !== JSON.stringify(request)
  ) {
    throw new Error(
      "An unresolved supplier receipt already exists for this warehouse.",
    );
  }

  localStorage.setItem(
    getStorageKey(userId, request.warehouseId),
    JSON.stringify(request),
  );
}

export function clearPendingWarehouseReceipt(
  userId: string,
  warehouseId: string,
  idempotencyKey: string,
): void {
  const existing = loadPendingWarehouseReceipt(
    userId,
    warehouseId,
  );

  if (
    existing?.idempotencyKey === idempotencyKey
  ) {
    localStorage.removeItem(
      getStorageKey(userId, warehouseId),
    );
  }
}