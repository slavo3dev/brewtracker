import type { WarehouseStockStatistics as Statistics } from "@/lib/inventory/warehouses/warehouse-stock.types";

type Props = {
  statistics: Statistics;
};

type StatisticCardProps = {
  label: string;
  value: number | null;
  description: string;
  valueClassName?: string;
};

function StatisticCard({
  label,
  value,
  description,
  valueClassName = "text-espresso-950",
}: StatisticCardProps) {
  return (
    <div className="rounded-2xl border border-latte-200 bg-white p-5">
      <p className="text-sm font-medium text-steam-400">{label}</p>

      <p
        className={`mt-2 text-3xl font-semibold tracking-tight ${valueClassName}`}
      >
        {value ?? "—"}
      </p>

      <p className="mt-2 text-xs text-steam-400">{description}</p>
    </div>
  );
}

export function WarehouseStockStatistics({ statistics }: Props) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatisticCard
        label="Tracked products"
        value={statistics.trackedProducts}
        description={`${statistics.activeProducts} active products`}
      />

      <StatisticCard
        label="In stock"
        value={statistics.inStock}
        description="Active products above minimum stock"
        valueClassName="text-emerald-700"
      />

      <StatisticCard
        label="Low stock"
        value={statistics.lowStock}
        description="Active products at or below minimum"
        valueClassName="text-amber-700"
      />

      <StatisticCard
        label="Out of stock"
        value={statistics.outOfStock}
        description="Active products with no available stock"
        valueClassName="text-red-700"
      />
    </div>
  );
}
