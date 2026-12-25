"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  getWarehouseReconciliationDetailsAction,
} from "../reconciliation-actions";

type DetailsActionResult = Awaited<
  ReturnType<
    typeof getWarehouseReconciliationDetailsAction
  >
>;

type ReconciliationDetails = Extract<
  DetailsActionResult,
  { success: true }
>["details"];

type Props = {
  warehouseId: string;
  reconciliationId: string;
  onClose: () => void;
};

// ============================================================
// Formatting
// ============================================================

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

function formatQuantity(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 3,
  }).format(value);
}

function formatDifference(value: number): string {
  return `${value > 0 ? "+" : ""}${formatQuantity(value)}`;
}

// ============================================================
// Reconciliation statistics
// ============================================================

function calculateStatistics(
  details: ReconciliationDetails | null,
) {
  const items = details?.items ?? [];

  return {
    totalProducts: items.length,

    matchingProducts: items.filter(
      (item) => item.adjustment_quantity === 0,
    ).length,

    surplusProducts: items.filter(
      (item) => item.adjustment_quantity > 0,
    ).length,

    shortageProducts: items.filter(
      (item) => item.adjustment_quantity < 0,
    ).length,
  };
}

// ============================================================
// Main dialog
// ============================================================

export function WarehouseReconciliationDetailsDialog({
  warehouseId,
  reconciliationId,
  onClose,
}: Props) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const [details, setDetails] =
    useState<ReconciliationDetails | null>(null);

  const [isLoading, setIsLoading] =
    useState(true);

  const [error, setError] =
    useState<string | null>(null);

  const [reloadKey, setReloadKey] =
    useState(0);

  // ==========================================================
  // Native dialog lifecycle
  // ==========================================================

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    return () => {
      if (dialog.open) {
        dialog.close();
      }
    };
  }, []);

  // ==========================================================
  // Load reconciliation details
  // ==========================================================

  useEffect(() => {
    let cancelled = false;

    async function loadDetails() {
      setIsLoading(true);
      setError(null);
      setDetails(null);

      try {
        const result =
          await getWarehouseReconciliationDetailsAction(
            warehouseId,
            reconciliationId,
          );

        if (cancelled) {
          return;
        }

        if (!result.success) {
          setError(result.error);
          return;
        }

        setDetails(result.details);
      } catch (error) {
        if (cancelled) {
          return;
        }

        setError(
          error instanceof Error
            ? error.message
            : "Unable to load reconciliation details.",
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadDetails();

    return () => {
      cancelled = true;
    };
  }, [
    warehouseId,
    reconciliationId,
    reloadKey,
  ]);

  // ==========================================================
  // Derived state
  // ==========================================================

  const statistics = useMemo(
    () => calculateStatistics(details),
    [details],
  );

  // ==========================================================
  // Render
  // ==========================================================

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="reconciliation-details-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-6xl overflow-y-auto rounded-2xl border border-latte-200 bg-white p-0 text-espresso-950 shadow-xl backdrop:bg-black/40"
    >
      {/* Header */}

      <header className="flex items-start justify-between gap-4 border-b border-latte-200 px-6 py-5">
        <div>
          <h2
            id="reconciliation-details-title"
            className="text-xl font-semibold text-espresso-950"
          >
            Stock reconciliation details
          </h2>

          <p className="mt-1 text-sm text-steam-400">
            Original physical inventory count and
            recorded stock discrepancies.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close reconciliation details"
          className="rounded-lg px-3 py-1 text-xl text-steam-400 transition hover:bg-latte-50 hover:text-espresso-950"
        >
          ×
        </button>
      </header>

      {/* Content */}

      <div
        className="space-y-6 p-6"
        aria-busy={isLoading}
      >
        {/* Loading state */}

        {isLoading && (
          <div
            role="status"
            className="rounded-xl border border-latte-200 bg-latte-50 px-6 py-10 text-center text-sm text-steam-400"
          >
            Loading reconciliation details...
          </div>
        )}

        {/* Error state */}

        {!isLoading && error && (
          <div
            role="alert"
            className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-5"
          >
            <h3 className="font-semibold text-red-800">
              Unable to load reconciliation
            </h3>

            <p className="text-sm text-red-700">
              {error}
            </p>

            <button
              type="button"
              onClick={() =>
                setReloadKey(
                  (current) => current + 1,
                )
              }
              className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-800 transition hover:bg-red-100"
            >
              Try again
            </button>
          </div>
        )}

        {/* Confirmed reconciliation */}

        {!isLoading && details && (
          <>
            {/* Transaction metadata */}

            <div className="space-y-4 rounded-2xl border border-latte-200 bg-latte-50 p-5">
              <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
                Confirmed reconciliation
              </span>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-steam-400">
                    Confirmed by
                  </p>

                  <p className="mt-1 text-sm font-medium text-espresso-950">
                    {details.confirmed_by_name ??
                      "Unknown user"}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-steam-400">
                    Confirmation date (UTC)
                  </p>

                  <p className="mt-1 text-sm font-medium text-espresso-950">
                    {formatDate(
                      details.confirmed_at,
                    )}
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <p className="text-xs font-medium text-steam-400">
                    Reconciliation reference
                  </p>

                  <p className="mt-1 break-all font-mono text-xs text-espresso-950">
                    {details.id}
                  </p>
                </div>
              </div>
            </div>

            {/* Statistics */}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-latte-200 bg-white p-4">
                <p className="text-xs text-steam-400">
                  Counted products
                </p>

                <p className="mt-2 text-2xl font-semibold text-espresso-950">
                  {statistics.totalProducts}
                </p>
              </div>

              <div className="rounded-xl border border-latte-200 bg-white p-4">
                <p className="text-xs text-steam-400">
                  Matching products
                </p>

                <p className="mt-2 text-2xl font-semibold text-espresso-950">
                  {statistics.matchingProducts}
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-xs text-emerald-700">
                  Products with surplus
                </p>

                <p className="mt-2 text-2xl font-semibold text-emerald-800">
                  {statistics.surplusProducts}
                </p>
              </div>

              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="text-xs text-red-700">
                  Products with shortage
                </p>

                <p className="mt-2 text-2xl font-semibold text-red-800">
                  {statistics.shortageProducts}
                </p>
              </div>
            </div>

            {/* Physical count table */}

            <div className="space-y-3">
              <div>
                <h3 className="font-semibold text-espresso-950">
                  Physical inventory count
                </h3>

                <p className="mt-1 text-xs leading-5 text-steam-400">
                  Expected quantities represent stock
                  balances at the time of confirmation.
                  Counted quantities represent the
                  confirmed physical inventory.
                </p>
              </div>

              <div className="overflow-x-auto rounded-xl border border-latte-200">
                <table className="w-full min-w-[850px] text-left text-sm">
                  <thead className="border-b border-latte-200 bg-latte-50">
                    <tr className="text-xs font-medium text-steam-400">
                      <th className="px-4 py-3">
                        Product
                      </th>

                      <th className="px-4 py-3 text-right">
                        Expected
                      </th>

                      <th className="px-4 py-3 text-right">
                        Counted
                      </th>

                      <th className="px-4 py-3 text-right">
                        Difference
                      </th>

                      <th className="px-4 py-3">
                        Reason
                      </th>

                      <th className="px-4 py-3">
                        Ledger
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-latte-200">
                    {details.items.map((item) => {
                      const difference =
                        item.adjustment_quantity;

                      return (
                        <tr
                          key={item.id}
                          className="align-top"
                        >
                          {/* Product */}

                          <td className="px-4 py-4">
                            <p className="font-medium text-espresso-950">
                              {item.product_name}
                            </p>

                            <p className="mt-1 text-xs text-steam-400">
                              SKU: {item.sku ?? "No SKU"}
                            </p>

                            <p className="mt-1 text-xs text-steam-400">
                              Unit:{" "}
                              {
                                item.base_unit_snapshot
                              }
                            </p>
                          </td>

                          {/* Expected quantity */}

                          <td className="whitespace-nowrap px-4 py-4 text-right tabular-nums">
                            {formatQuantity(
                              item.expected_quantity,
                            )}
                          </td>

                          {/* Counted quantity */}

                          <td className="whitespace-nowrap px-4 py-4 text-right font-medium tabular-nums">
                            {formatQuantity(
                              item.counted_quantity,
                            )}
                          </td>

                          {/* Difference */}

                          <td className="whitespace-nowrap px-4 py-4 text-right">
                            <span
                              className={`font-semibold tabular-nums ${
                                difference > 0
                                  ? "text-emerald-700"
                                  : difference < 0
                                    ? "text-red-700"
                                    : "text-steam-400"
                              }`}
                            >
                              {formatDifference(
                                difference,
                              )}
                            </span>

                            <p className="mt-1 text-xs text-steam-400">
                              {difference > 0
                                ? "Surplus"
                                : difference < 0
                                  ? "Shortage"
                                  : "Matching"}
                            </p>
                          </td>

                          {/* Reason */}

                          <td className="max-w-64 whitespace-pre-wrap break-words px-4 py-4 text-steam-400">
                            {item.reason ?? "—"}
                          </td>

                          {/* Ledger reference */}

                          <td className="px-4 py-4">
                            {item.movement_id ? (
                              <span
                                title={
                                  item.movement_id
                                }
                                className="text-xs font-medium text-emerald-700"
                              >
                                Movement recorded
                              </span>
                            ) : (
                              <span className="text-xs text-steam-400">
                                No adjustment
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Reconciliation notes */}

            <div className="rounded-xl border border-latte-200 bg-latte-50 p-4">
              <h3 className="text-sm font-semibold text-espresso-950">
                Reconciliation notes
              </h3>

              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-steam-400">
                {details.notes ??
                  "No additional notes recorded."}
              </p>
            </div>

            {/* Immutability notice */}

            <p className="text-xs leading-5 text-steam-400">
              This confirmed reconciliation is a
              permanent inventory record. It cannot
              be edited or deleted. Any subsequent
              stock correction must be recorded as a
              new authorized inventory transaction.
            </p>
          </>
        )}
      </div>

      {/* Footer */}

      <footer className="flex justify-end border-t border-latte-200 px-6 py-4">
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-latte-200 bg-white px-5 py-2.5 text-sm font-medium text-espresso-950 transition hover:bg-latte-50"
        >
          Close
        </button>
      </footer>
    </dialog>
  );
}