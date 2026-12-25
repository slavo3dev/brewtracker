import { WAREHOUSE_STOCK_STATUS_LABELS } from "@/lib/inventory/warehouses/warehouse-stock.constants";

import type {
  WarehouseStockProduct,
  WarehouseStockStatus,
} from "@/lib/inventory/warehouses/warehouse-stock.types";

type Props = {
  products: WarehouseStockProduct[];
  isInitialized: boolean;
};

const STOCK_STATUS_CLASSES: Record<WarehouseStockStatus, string> = {
  not_initialized: "bg-slate-100 text-slate-700",

  in_stock: "bg-emerald-100 text-emerald-800",

  low_stock: "bg-amber-100 text-amber-800",

  out_of_stock: "bg-red-100 text-red-800",
};

const quantityFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
});

function formatQuantity(quantity: number | null): string {
  if (quantity === null) {
    return "—";
  }

  return quantityFormatter.format(quantity);
}

function StockStatusBadge({ status }: { status: WarehouseStockStatus }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${STOCK_STATUS_CLASSES[status]}`}
    >
      {WAREHOUSE_STOCK_STATUS_LABELS[status]}
    </span>
  );
}

function ProductAssignmentBadge({
  product,
}: {
  product: WarehouseStockProduct;
}) {
  if (!product.assignment_id) {
    return (
      <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
        Unassigned
      </span>
    );
  }

  if (!product.assignment_is_active || !product.product_is_active) {
    return (
      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
        Inactive
      </span>
    );
  }

  return (
    <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">
      Active
    </span>
  );
}

function getQuantityClassName(product: WarehouseStockProduct): string {
  switch (product.stock_status) {
    case "out_of_stock":
      return "text-red-700";

    case "low_stock":
      return "text-amber-700";

    case "in_stock":
      return "text-emerald-700";

    default:
      return "text-steam-400";
  }
}

export function WarehouseStockTable({ products, isInitialized }: Props) {
  if (products.length === 0) {
    return (
      <div className="rounded-2xl border border-latte-200 bg-white px-6 py-12 text-center">
        <h3 className="font-medium text-espresso-950">No products found</h3>

        <p className="mt-2 text-sm text-steam-400">
          No warehouse products match the selected filters.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-latte-200 bg-white">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-latte-200 bg-latte-50 text-xs font-medium uppercase tracking-wide text-steam-400">
            <tr>
              <th scope="col" className="px-5 py-4">
                Product
              </th>

              <th scope="col" className="px-5 py-4">
                Packaging
              </th>

              <th
                scope="col"
                className="whitespace-nowrap px-5 py-4 text-right"
              >
                On hand
              </th>

              <th
                scope="col"
                className="whitespace-nowrap px-5 py-4 text-right"
              >
                Minimum
              </th>

              <th
                scope="col"
                className="whitespace-nowrap px-5 py-4 text-right"
              >
                Target
              </th>

              <th
                scope="col"
                className="whitespace-nowrap px-5 py-4 text-right"
              >
                Replenishment
              </th>

              <th scope="col" className="px-5 py-4">
                Stock status
              </th>

              <th scope="col" className="px-5 py-4">
                Assignment
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-latte-200">
            {products.map((product) => (
              <tr
                key={product.product_id}
                className="transition hover:bg-latte-50"
              >
                {/* Product */}

                <td className="min-w-48 px-5 py-4">
                  <p className="font-medium text-espresso-950">
                    {product.product_name}
                  </p>

                  <p className="mt-1 text-xs text-steam-400">
                    SKU: {product.sku ?? "No SKU"}
                  </p>

                  {product.category && (
                    <p className="mt-1 text-xs text-steam-400">
                      {product.category}
                    </p>
                  )}
                </td>

                {/* Packaging */}

                <td className="min-w-40 px-5 py-4">
                  <p className="text-espresso-950">
                    {product.package_description ||
                      `1 ${product.issue_unit} = ${formatQuantity(
                        product.units_per_issue_unit,
                      )} ${product.base_unit}`}
                  </p>

                  <p className="mt-1 text-xs text-steam-400">
                    Base unit: {product.base_unit}
                  </p>
                </td>

                {/* On hand */}

                <td className="whitespace-nowrap px-5 py-4 text-right">
                  <p
                    className={`font-semibold tabular-nums ${getQuantityClassName(
                      product,
                    )}`}
                  >
                    {formatQuantity(product.on_hand_quantity)}
                  </p>

                  {isInitialized && (
                    <p className="mt-1 text-xs text-steam-400">
                      {product.base_unit}
                    </p>
                  )}
                </td>

                {/* Minimum stock */}

                <td className="whitespace-nowrap px-5 py-4 text-right tabular-nums text-espresso-950">
                  {formatQuantity(product.minimum_stock_level)}
                </td>

                {/* Target stock */}

                <td className="whitespace-nowrap px-5 py-4 text-right tabular-nums text-espresso-950">
                  {formatQuantity(product.par_level)}
                </td>

                {/* Suggested replenishment */}

                <td className="whitespace-nowrap px-5 py-4 text-right">
                  <span
                    className={`font-medium tabular-nums ${
                      product.suggested_replenishment !== null &&
                      product.suggested_replenishment > 0
                        ? "text-copper-500"
                        : "text-steam-400"
                    }`}
                  >
                    {formatQuantity(product.suggested_replenishment)}
                  </span>
                </td>

                {/* Stock status */}

                <td className="px-5 py-4">
                  <StockStatusBadge status={product.stock_status} />
                </td>

                {/* Assignment status */}

                <td className="px-5 py-4">
                  <ProductAssignmentBadge product={product} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
