import { validateWarehouseStockUuid } from "./warehouse-stock.validation";

const RECEIPT_STORAGE_PREFIX = "brewtracker:warehouse-supplier-receipt:v1";

const RECONCILIATION_STORAGE_PREFIX =
  "brewtracker:warehouse-reconciliation-transaction:v1";

// ============================================================
// Storage keys
// ============================================================

export function getWarehouseReceiptStorageKey(
  userId: string,
  warehouseId: string,
): string {
  return `${RECEIPT_STORAGE_PREFIX}:${userId}:${warehouseId}`;
}

export function getWarehouseTransactionStorageKey(
  userId: string,
  warehouseId: string,
): string {
  validateWarehouseStockUuid(userId, "User");
  validateWarehouseStockUuid(warehouseId, "Warehouse");

  return `${RECONCILIATION_STORAGE_PREFIX}:${userId}:${warehouseId}`;
}

// ============================================================
// Pending storage checks
// ============================================================

export function hasPendingWarehouseReceipt(
  userId: string,
  warehouseId: string,
): boolean {
  const key = getWarehouseReceiptStorageKey(userId, warehouseId);

  return window.localStorage.getItem(key) !== null;
}

export function hasPendingWarehouseTransaction(
  userId: string,
  warehouseId: string,
): boolean {
  const key = getWarehouseTransactionStorageKey(userId, warehouseId);

  return window.localStorage.getItem(key) !== null;
}
