import type { WarehouseStockOverview } from "./warehouse-stock.types";

export function getWarehouseAvailableQuantity(
  stock: WarehouseStockOverview | null,
  productId: string,
): number | null {
  if (!stock || !stock.is_initialized) {
    return null;
  }

  const product = stock.products.find(
    (candidate) => candidate.product_id === productId,
  );

  return product ? product.on_hand_quantity : 0;
}

export function exceedsWarehouseAvailableStock(
  requestedQuantity: number,
  availableQuantity: number | null,
): boolean {
  if (availableQuantity === null) {
    return false;
  }

  return (
    Math.round(requestedQuantity * 1000) > Math.round(availableQuantity * 1000)
  );
}
