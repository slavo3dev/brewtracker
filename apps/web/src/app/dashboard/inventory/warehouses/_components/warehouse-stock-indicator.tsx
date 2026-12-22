import type { WarehouseStockSummary } from "@/lib/inventory/warehouses/warehouse-stock.types";

import type { WarehouseStatus } from "@/lib/inventory/warehouses/warehouse.types";

type Props = {
  summary: WarehouseStockSummary | null;
  warehouseStatus: WarehouseStatus;
};

export function WarehouseStockIndicator({ summary, warehouseStatus }: Props) {
  if (warehouseStatus === "archived") {
    return (
      <span className="whitespace-nowrap text-xs text-steam-400">
        Read-only
      </span>
    );
  }

  if (!summary) {
    return (
      <span className="whitespace-nowrap text-xs text-steam-400">
        Unavailable
      </span>
    );
  }

  if (!summary.isInitialized) {
    return (
      <span className="inline-flex whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
        Not initialized
      </span>
    );
  }

  if (summary.activeProductCount === 0) {
    return (
      <span className="whitespace-nowrap text-xs text-steam-400">
        No active products
      </span>
    );
  }

  if (summary.lowStockCount === null || summary.outOfStockCount === null) {
    return (
      <span className="whitespace-nowrap text-xs text-steam-400">
        Unavailable
      </span>
    );
  }

  const lowStockCount = summary.lowStockCount;

  const outOfStockCount = summary.outOfStockCount;

  if (lowStockCount === 0 && outOfStockCount === 0) {
    return (
      <span className="inline-flex whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">
        Stock available
      </span>
    );
  }

  return (
    <div className="flex min-w-28 flex-col items-start gap-1.5">
      {lowStockCount > 0 && (
        <span className="inline-flex whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium tabular-nums text-amber-800">
          {lowStockCount} low stock
        </span>
      )}

      {outOfStockCount > 0 && (
        <span className="inline-flex whitespace-nowrap rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium tabular-nums text-red-800">
          {outOfStockCount} out of stock
        </span>
      )}
    </div>
  );
}
