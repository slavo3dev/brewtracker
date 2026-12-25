import { validateWarehouseStockUuid } from "./warehouse-stock.validation";

export async function withWarehouseTransactionLock<T>(
  userId: string,
  warehouseId: string,
  operation: () => T,
): Promise<T> {
  validateWarehouseStockUuid(userId, "User");
  validateWarehouseStockUuid(warehouseId, "Warehouse");

  if (
    typeof navigator === "undefined" ||
    !navigator.locks ||
    typeof navigator.locks.request !== "function"
  ) {
    throw new Error(
      "Secure warehouse transaction recovery is not " +
        "supported by this browser or connection. " +
        "Use a supported browser over HTTPS before " +
        "starting another transaction.",
    );
  }

  const lockName =
    `brewtracker:warehouse-transaction-lock:v1:` +
    `${userId.toLowerCase()}:${warehouseId.toLowerCase()}`;

  return navigator.locks.request(lockName, { mode: "exclusive" }, operation);
}
