import type { DriverTransferStockProduct } from "./driver-transfer-stock.types";

export function getProjectedDriverQuantity(
  expectedQuantity: number | null,
  transferQuantity: number,
  direction: "warehouse_issue" | "warehouse_return",
): number | null {
  if (
    expectedQuantity === null ||
    !Number.isFinite(expectedQuantity) ||
    !Number.isFinite(transferQuantity) ||
    transferQuantity < 0
  ) {
    return null;
  }

  const current = Math.round(expectedQuantity * 1000);
  const transfer = Math.round(transferQuantity * 1000);

  if (
    !Number.isSafeInteger(current) ||
    !Number.isSafeInteger(transfer)
  ) {
    return null;
  }

  const projected =
    current + (direction === "warehouse_issue" ? transfer : -transfer);

  return Number.isSafeInteger(projected) ? projected / 1000 : null;
}

export function isDriverStockVisible(
  product: DriverTransferStockProduct,
  showZeroBalances: boolean,
): boolean {
  // Unknown, inconsistent and negative balances are never hidden.
  return showZeroBalances || product.expectedQuantity !== 0;
}

export function formatDriverStockQuantity(quantity: number): string {
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 3,
  }).format(quantity);
}
