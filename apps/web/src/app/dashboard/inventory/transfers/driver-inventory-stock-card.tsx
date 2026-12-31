"use client";

import { useState } from "react";
import Link from "next/link";

import type { DriverTransferStockOverview } from "@/lib/inventory/drivers/driver-transfer-stock.types";
import {
  formatDriverStockQuantity,
  isDriverStockVisible,
} from "@/lib/inventory/drivers/driver-transfer-stock.utils";

type Props = {
  driverId: string;
  driverName: string | null;
  data: DriverTransferStockOverview | null;
  error: string | null;
  isLoading: boolean;
  onRefresh: () => void;
  disabled: boolean;
};

export function DriverInventoryStockCard({
  driverId,
  driverName,
  data,
  error,
  isLoading,
  onRefresh,
  disabled,
}: Props) {
  const [showZeroBalances, setShowZeroBalances] = useState(false);
  const rows = data?.products.filter((product) =>
    isDriverStockVisible(product, showZeroBalances),
  ) ?? [];

  return (
    <section
      aria-label="Driver inventory"
      className="min-w-0 rounded-2xl border border-latte-200 bg-crema-0 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-espresso-950">
          Driver / Van inventory
        </h2>

        {driverName ? (
          <button
            type="button"
            onClick={onRefresh}
            disabled={disabled || isLoading}
            className="text-xs font-semibold text-copper-700 underline underline-offset-2 disabled:opacity-50"
          >
            Refresh
          </button>
        ) : null}
      </div>

      {!driverName ? (
        <p className="mt-3 text-sm text-steam-400">
          Select a driver to view inventory assigned to their van.
        </p>
      ) : (
        <>
          <p className="mt-2 break-words text-sm font-medium text-espresso-950">
            {driverName}
          </p>

          <p className="mt-1 text-xs leading-5 text-steam-400">
            Synchronized stock across all warehouses. Pending offline movements
            may not be included.
          </p>

          {isLoading ? (
            <p role="status" className="mt-3 text-xs text-steam-400">
              {data ? "Refreshing inventory..." : "Loading inventory..."}
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
              {error}
              {data ? " Showing the last successful snapshot." : ""}
            </p>
          ) : null}

          {data ? (
            <>
              <p className="mt-3 text-xs text-steam-400">
                {error || isLoading ? "Last successful snapshot" : "Updated"}:{" "}
                {new Date(data.asOf).toLocaleString()}
              </p>

              <label className="mt-4 flex items-center gap-2 text-xs text-espresso-950">
                <input
                  type="checkbox"
                  checked={showZeroBalances}
                  onChange={(event) => setShowZeroBalances(event.target.checked)}
                  className="accent-copper-600"
                />
                Show zero balances
              </label>

              {rows.length === 0 ? (
                <p className="mt-4 rounded-xl bg-latte-50 p-3 text-sm text-steam-400">
                  {data.products.length === 0
                    ? "No recorded movements or confirmed counts for this driver."
                    : "No nonzero or unreconciled balances."}
                </p>
              ) : (
                <ul className="mt-3 max-h-[32rem] divide-y divide-latte-200 overflow-y-auto pr-1">
                  {rows.map((product) => (
                    <li key={product.productId} className="py-3 first:pt-1">
                      <p className="break-words text-sm font-medium text-espresso-950">
                        {product.productName}
                      </p>
                      <p className="mt-0.5 text-xs text-steam-400">
                        {product.sku ? `SKU: ${product.sku} · ` : ""}
                        Base unit: {product.baseUnit}
                        {!product.isActive ? " · Inactive" : ""}
                      </p>

                      {product.unitMismatch ? (
                        <p className="mt-2 text-xs font-medium text-amber-800">
                          Unit mismatch — verify product configuration and reconcile stock.
                        </p>
                      ) : product.expectedQuantity === null ? (
                        <>
                          <p className="mt-2 text-xs font-medium text-amber-800">
                            Not reconciled
                          </p>
                          {product.recordedNetQuantity !== null ? (
                            <p className="mt-1 text-xs text-steam-400">
                              Recorded net movement:{" "}
                              {formatDriverStockQuantity(product.recordedNetQuantity)}{" "}
                              {product.baseUnit}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <p className={`mt-2 text-sm font-semibold tabular-nums ${
                          product.expectedQuantity < 0 ? "text-amber-800" : "text-espresso-950"
                        }`}>
                          {formatDriverStockQuantity(product.expectedQuantity)}{" "}
                          {product.baseUnit}
                          {product.expectedQuantity < 0 ? " · Needs reconciliation" : ""}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <p className="mt-3 text-xs leading-5 text-steam-400">
                Expected stock is the last confirmed physical count plus
                synchronized movements since that count.
              </p>
            </>
          ) : null}

          {driverId && !disabled ? (
            <Link
              href={{
                pathname: "/dashboard/inventory/reconciliation",
                query: { driverId },
              }}
              className="mt-5 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-latte-200 bg-latte-50 px-3 py-2.5 text-center text-sm font-semibold text-copper-700 transition-colors hover:border-copper-300 hover:bg-copper-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-copper-500/30"
            >
              Reconcile driver inventory
              <span aria-hidden="true">→</span>
            </Link>
          ) : null}
        </>
      )}
    </section>
  );
}
