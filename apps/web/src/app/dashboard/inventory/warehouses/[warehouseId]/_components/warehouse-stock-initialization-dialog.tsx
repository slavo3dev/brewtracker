"use client";

import { useEffect, useRef, useState } from "react";

import { WAREHOUSE_STOCK_MAX_NOTES_LENGTH } from "@/lib/inventory/warehouses/warehouse-stock.constants";

import { validateWarehouseStockInitializationInput } from "@/lib/inventory/warehouses/warehouse-stock.validation";

import { parseWarehouseStockQuantity } from "@/lib/inventory/warehouses/warehouse-product.validation";

import type {
  InitializeWarehouseStockInput,
  WarehouseStockInitializationPreview,
  WarehouseStockInitializationProduct,
} from "@/lib/inventory/warehouses/warehouse-stock.types";

import {
  getWarehouseStockInitializationPreviewAction,
  initializeWarehouseStockAction,
} from "../stock-actions";

type Props = {
  warehouseId: string;
  onClose: () => void;
  onSuccess: () => void;
};

const quantityFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
});

function formatQuantity(value: number): string {
  return quantityFormatter.format(value);
}

function getCountedQuantity(
  value: string,
  product: WarehouseStockInitializationProduct,
): number | null {
  if (!value.trim()) {
    return null;
  }

  try {
    return parseWarehouseStockQuantity(
      value,
      "Physical count",
      product.allows_partial_base_unit,
    );
  } catch {
    return null;
  }
}

function calculateAdjustment(
  countedQuantity: number,
  ledgerBalance: number,
): number {
  return (
    (Math.round(countedQuantity * 1000) - Math.round(ledgerBalance * 1000)) /
    1000
  );
}

export function WarehouseStockInitializationDialog({
  warehouseId,
  onClose,
  onSuccess,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const submittingRef = useRef(false);

  const requestRef = useRef<InitializeWarehouseStockInput | null>(null);

  const [preview, setPreview] =
    useState<WarehouseStockInitializationPreview | null>(null);

  const [counts, setCounts] = useState<Record<string, string>>({});

  const [notes, setNotes] = useState("");

  const [confirmed, setConfirmed] = useState(false);

  const [isLoading, setIsLoading] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [retryRequired, setRetryRequired] = useState(false);

  // ==========================================================
  // Open native dialog
  // ==========================================================

  useEffect(() => {
    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }

    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

  // ==========================================================
  // Load initialization preview
  // ==========================================================

  useEffect(() => {
    let cancelled = false;

    async function loadPreview() {
      try {
        const result =
          await getWarehouseStockInitializationPreviewAction(warehouseId);

        if (cancelled) {
          return;
        }

        if (!result.success) {
          setError(result.error);
          return;
        }

        setPreview(result.preview);

        setCounts(
          Object.fromEntries(
            result.preview.products.map((product) => [product.product_id, ""]),
          ),
        );
      } catch {
        if (!cancelled) {
          setError("Unable to load the initialization preview.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadPreview();

    return () => {
      cancelled = true;
    };
  }, [warehouseId]);

  // ==========================================================
  // Derived values
  // ==========================================================

  const products = preview?.products ?? [];

  const countedProducts = products.filter(
    (product) =>
      getCountedQuantity(counts[product.product_id] ?? "", product) !== null,
  ).length;

  const allProductsCounted =
    products.length > 0 && countedProducts === products.length;

  const formLocked = isSubmitting || retryRequired;

  const canSubmit =
    !isLoading &&
    !isSubmitting &&
    preview !== null &&
    allProductsCounted &&
    confirmed;

  // ==========================================================
  // Form handlers
  // ==========================================================

  function updateCount(productId: string, value: string) {
    if (formLocked) {
      return;
    }

    setCounts((current) => ({
      ...current,
      [productId]: value,
    }));

    setConfirmed(false);
    setError(null);
  }

  function closeDialog() {
    if (submittingRef.current) {
      return;
    }

    if (
      retryRequired &&
      !window.confirm(
        "The previous request outcome is uncertain. Close this dialog and refresh warehouse stock before starting another initialization?",
      )
    ) {
      return;
    }

    onClose();
  }

  // ==========================================================
  // Confirm opening stock
  // ==========================================================

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submittingRef.current || !preview || !canSubmit) {
      return;
    }

    let request = requestRef.current;

    try {
      if (!request) {
        request = {
          warehouseId,
          idempotencyKey: crypto.randomUUID(),
          snapshotToken: preview.snapshot_token,
          notes,
          items: products.map((product) => ({
            productId: product.product_id,
            countedQuantity: counts[product.product_id] ?? "",
          })),
        };

        validateWarehouseStockInitializationInput(request, preview);

        requestRef.current = request;
      }
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : "Invalid physical stock count.",
      );

      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setError(null);

    try {
      const result = await initializeWarehouseStockAction(request);

      if (!result.success) {
        // Preserve the original request and key.
        // The database transaction may need to
        // be retried without changing its payload.

        setRetryRequired(true);
        setError(result.error);

        return;
      }

      onSuccess();
    } catch {
      setRetryRequired(true);

      setError(
        "The initialization result could not be confirmed. Retry the same request to avoid duplicate processing.",
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="warehouse-initialization-title"
      onCancel={(event) => {
        event.preventDefault();
        closeDialog();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-5xl overflow-hidden rounded-2xl border border-latte-200 bg-white p-0 shadow-2xl backdrop:bg-black/40"
    >
      <form onSubmit={handleSubmit} className="flex max-h-[90dvh] flex-col">
        {/* Header */}

        <header className="flex items-start justify-between gap-4 border-b border-latte-200 px-6 py-5">
          <div>
            <h2
              id="warehouse-initialization-title"
              className="text-xl font-semibold text-espresso-950"
            >
              Initialize warehouse stock
            </h2>

            <p className="mt-1 text-sm text-steam-400">
              {preview?.warehouse_name ?? "Confirm opening inventory"}
            </p>
          </div>

          <button
            type="button"
            onClick={closeDialog}
            disabled={isSubmitting}
            aria-label="Close dialog"
            className="rounded-full px-3 py-1 text-xl text-steam-400 hover:bg-latte-100 disabled:opacity-50"
          >
            ×
          </button>
        </header>

        {/* Scrollable content */}

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {isLoading && (
            <p
              role="status"
              className="py-10 text-center text-sm text-steam-400"
            >
              Loading warehouse products...
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {retryRequired && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Retry the unchanged request if the failure was temporary. If the
              stock snapshot is outdated, close this dialog and reopen it to
              obtain a fresh preview.
            </div>
          )}

          {preview && (
            <>
              {/* Instructions */}

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <h3 className="text-sm font-semibold text-amber-900">
                  One-time opening stock count
                </h3>

                <p className="mt-2 text-sm leading-6 text-amber-800">
                  Enter the actual physical quantity of every listed product in
                  its base unit. Enter zero explicitly when a product is
                  physically out of stock.
                </p>

                <p className="mt-2 text-sm text-amber-800">
                  Existing inventory movements will be preserved. Only the
                  differences will generate opening stock adjustment movements.
                </p>
              </div>

              {/* Count progress */}

              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-espresso-950">
                    Physical count progress
                  </p>

                  <p className="text-sm text-steam-400">
                    {countedProducts} of {products.length} counted
                  </p>
                </div>

                <progress
                  aria-label="Physical count progress"
                  value={countedProducts}
                  max={products.length || 1}
                  className="h-2 w-full accent-emerald-600"
                />
              </div>

              {products.length === 0 ? (
                <div className="rounded-xl border border-latte-200 p-6 text-center text-sm text-steam-400">
                  No accountable products are available for initialization.
                  Assign warehouse products first.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-latte-200">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-latte-200 bg-latte-50 text-xs uppercase text-steam-400">
                      <tr>
                        <th scope="col" className="px-4 py-3">
                          Product
                        </th>

                        <th scope="col" className="px-4 py-3">
                          Base unit
                        </th>

                        <th
                          scope="col"
                          className="whitespace-nowrap px-4 py-3 text-right"
                        >
                          Ledger balance
                        </th>

                        <th scope="col" className="px-4 py-3">
                          Physical count
                        </th>

                        <th scope="col" className="px-4 py-3 text-right">
                          Adjustment
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-latte-200">
                      {products.map((product) => {
                        const rawCount = counts[product.product_id] ?? "";

                        const countedQuantity = getCountedQuantity(
                          rawCount,
                          product,
                        );

                        const adjustment =
                          countedQuantity === null
                            ? null
                            : calculateAdjustment(
                                countedQuantity,
                                product.ledger_balance,
                              );

                        const invalid =
                          rawCount.trim() !== "" && countedQuantity === null;

                        return (
                          <tr key={product.product_id}>
                            <td className="min-w-48 px-4 py-4">
                              <p className="font-medium text-espresso-950">
                                {product.product_name}
                              </p>

                              <p className="mt-1 text-xs text-steam-400">
                                SKU: {product.sku ?? "No SKU"}
                              </p>

                              {!product.assignment_id ? (
                                <p className="mt-1 text-xs text-amber-700">
                                  Historically unassigned
                                </p>
                              ) : !product.assignment_is_active ||
                                !product.product_is_active ? (
                                <p className="mt-1 text-xs text-steam-400">
                                  Inactive product
                                </p>
                              ) : null}
                            </td>

                            <td className="px-4 py-4 text-steam-400">
                              {product.base_unit}
                            </td>

                            <td className="px-4 py-4 text-right tabular-nums">
                              {formatQuantity(product.ledger_balance)}
                            </td>

                            <td className="px-4 py-4">
                              <input
                                type="text"
                                inputMode={
                                  product.allows_partial_base_unit
                                    ? "decimal"
                                    : "numeric"
                                }
                                aria-label={`Physical count for ${product.product_name}`}
                                aria-invalid={invalid}
                                autoComplete="off"
                                placeholder="Enter count"
                                value={rawCount}
                                disabled={formLocked}
                                onChange={(event) =>
                                  updateCount(
                                    product.product_id,
                                    event.target.value,
                                  )
                                }
                                className={`w-32 rounded-lg border px-3 py-2 text-right text-sm tabular-nums outline-none disabled:bg-latte-50 ${
                                  invalid
                                    ? "border-red-400"
                                    : "border-latte-200 focus:border-copper-500"
                                }`}
                              />

                              {invalid && (
                                <p className="mt-1 text-xs text-red-700">
                                  Invalid quantity
                                </p>
                              )}
                            </td>

                            <td className="whitespace-nowrap px-4 py-4 text-right">
                              <span
                                className={`font-medium tabular-nums ${
                                  adjustment === null || adjustment === 0
                                    ? "text-steam-400"
                                    : adjustment > 0
                                      ? "text-emerald-700"
                                      : "text-red-700"
                                }`}
                              >
                                {adjustment === null
                                  ? "—"
                                  : `${
                                      adjustment > 0 ? "+" : ""
                                    }${formatQuantity(adjustment)}`}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Optional notes */}

              <div>
                <label
                  htmlFor="warehouse-initialization-notes"
                  className="mb-2 block text-sm font-medium text-espresso-950"
                >
                  Notes (optional)
                </label>

                <textarea
                  id="warehouse-initialization-notes"
                  rows={3}
                  value={notes}
                  disabled={formLocked}
                  maxLength={WAREHOUSE_STOCK_MAX_NOTES_LENGTH}
                  onChange={(event) => {
                    setNotes(event.target.value);
                    setConfirmed(false);
                  }}
                  placeholder="Additional information about the opening stock count..."
                  className="w-full resize-y rounded-xl border border-latte-200 px-4 py-3 text-sm outline-none focus:border-copper-500 disabled:bg-latte-50"
                />

                <p className="mt-1 text-right text-xs text-steam-400">
                  {notes.length}/{WAREHOUSE_STOCK_MAX_NOTES_LENGTH}
                </p>
              </div>

              {/* Explicit confirmation */}

              <label className="flex items-start gap-3 rounded-xl border border-latte-200 bg-latte-50 p-4">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={!allProductsCounted || formLocked}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-1 size-4 accent-emerald-600"
                />

                <span className="text-sm leading-6 text-espresso-950">
                  I confirm that all listed products have been physically
                  counted and that these quantities represent the warehouse's
                  opening stock. I understand that this initialization cannot be
                  repeated or edited.
                </span>
              </label>
            </>
          )}
        </div>

        {/* Footer */}

        <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-latte-200 bg-white px-6 py-4">
          <button
            type="button"
            onClick={closeDialog}
            disabled={isSubmitting}
            className="rounded-full border border-latte-200 px-5 py-2.5 text-sm font-medium text-espresso-950 hover:bg-latte-50 disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting
              ? "Initializing..."
              : retryRequired
                ? "Retry initialization"
                : "Confirm opening stock"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
