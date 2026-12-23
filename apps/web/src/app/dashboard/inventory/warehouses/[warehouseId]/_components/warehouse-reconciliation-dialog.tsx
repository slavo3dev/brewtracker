"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  getWarehouseReconciliationPreviewAction,
  confirmWarehouseReconciliationAction,
  resolveWarehouseReconciliationTransactionAction,
} from "../reconciliation-actions";

import {
  calculateWarehouseReconciliation,
  validateWarehouseReconciliationInput,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.validation";

import {
  parseWarehouseStockQuantity,
} from "@/lib/inventory/warehouses/warehouse-product.validation";

import {
  loadPendingWarehouseTransaction,
  savePendingWarehouseTransaction,
  clearPendingWarehouseTransaction,
} from "@/lib/inventory/warehouses/warehouse-reconciliation-recovery";

import {
  WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.constants";

import type {
  ConfirmWarehouseReconciliationInput,
  WarehouseReconciliationPreview,
  WarehouseReconciliationProduct,
  WarehouseReconciliationCalculation,
  WarehouseReconciliationInputItem,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.types";

type Props = {
  warehouseId: string;
  userId: string;
  onClose: () => void;
  onSuccess: (reconciliationId: string) => void;
};

type CountEntry = {
  countedQuantity: string;
  reason: string;
};

type CountEntries = Record<string, CountEntry>;

const quantityFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
});

function formatQuantity(quantity: number): string {
  return quantityFormatter.format(quantity);
}

function formatSignedQuantity(quantity: number): string {
  return `${quantity > 0 ? "+" : ""}${formatQuantity(quantity)}`;
}

function getProductCalculation(
  product: WarehouseReconciliationProduct,
  entry: CountEntry | undefined,
): WarehouseReconciliationCalculation | null {
  if (!entry?.countedQuantity.trim()) {
    return null;
  }

  try {
    const countedQuantity = parseWarehouseStockQuantity(
      entry.countedQuantity,
      product.product_name,
      product.allows_partial_base_unit,
    );

    return calculateWarehouseReconciliation(
      product.ledger_balance,
      countedQuantity,
    );
  } catch {
    return null;
  }
}

function createEmptyEntries(
  preview: WarehouseReconciliationPreview,
): CountEntries {
  return Object.fromEntries(
    preview.products.map((product) => [
      product.product_id,
      {
        countedQuantity: "",
        reason: "",
      },
    ]),
  );
}

function createRecoveredEntries(
  items: WarehouseReconciliationInputItem[],
): CountEntries {
  return Object.fromEntries(
    items.map((item) => [
      item.productId,
      {
        countedQuantity: item.countedQuantity,
        reason: item.reason,
      },
    ]),
  );
}

export function WarehouseReconciliationDialog({
  warehouseId,
  userId,
  onClose,
  onSuccess,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const submittingRef = useRef(false);

  const requestRef =
    useRef<ConfirmWarehouseReconciliationInput | null>(null);

  const [preview, setPreview] =
    useState<WarehouseReconciliationPreview | null>(null);

  const [entries, setEntries] =
    useState<CountEntries>({});

  const [notes, setNotes] = useState("");

  const [confirmed, setConfirmed] = useState(false);

  const [isLoading, setIsLoading] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const [isResolving, setIsResolving] =
  useState(false);

  const [retryRequired, setRetryRequired] = useState(false);

  const [recoveryBlocked, setRecoveryBlocked] =
    useState(false);

  const [recoveredRequest, setRecoveredRequest] =
    useState<ConfirmWarehouseReconciliationInput | null>(null);

  const [error, setError] = useState<string | null>(null);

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
  // Restore pending request or load a fresh preview
  // ==========================================================

  useEffect(() => {
    let cancelled = false;

    async function initializeDialog() {
      setIsLoading(true);
      setError(null);

      try {
        const pending = loadPendingWarehouseTransaction(
          userId,
          warehouseId,
        );

        if (pending) {
          if (pending.type !== "reconciliation") {
            throw new Error(
              "A pending warehouse adjustment must be resolved first.",
            );
          }

          if (cancelled) {
            return;
          }

          requestRef.current = pending.request;

          setRecoveredRequest(pending.request);

          setEntries(
            createRecoveredEntries(pending.request.items),
          );

          setNotes(pending.request.notes);
          setConfirmed(true);
          setRetryRequired(true);

          setError(
            "A previously submitted reconciliation was recovered. " +
              "Retry the original request to establish its outcome.",
          );

          return;
        }
      } catch (error) {
        if (!cancelled) {
          setRecoveryBlocked(true);

          setError(
            error instanceof Error
              ? error.message
              : "Unable to recover the pending transaction.",
          );
        }

        return;
      }

      try {
        const result =
          await getWarehouseReconciliationPreviewAction(
            warehouseId,
          );

        if (cancelled) {
          return;
        }

        if (!result.success) {
          setError(result.error);
          return;
        }

        setPreview(result.preview);

        setEntries(
          createEmptyEntries(result.preview),
        );
      } catch (error) {
        if (!cancelled) {
          setError(
            error instanceof Error
              ? error.message
              : "Unable to load the reconciliation preview.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void initializeDialog().finally(() => {
      if (!cancelled) {
        setIsLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [userId, warehouseId]);

  // ==========================================================
  // Derived reconciliation rows
  // ==========================================================

  const rows = useMemo(() => {
    return (preview?.products ?? []).map((product) => {
      const entry = entries[product.product_id];

      return {
        product,
        entry,
        calculation: getProductCalculation(
          product,
          entry,
        ),
      };
    });
  }, [preview, entries]);

  // ==========================================================
  // Reconciliation statistics
  // ==========================================================

  const statistics = useMemo(() => {
    const countedRows = rows.filter(
      (row) => row.calculation !== null,
    );

    const discrepancyRows = countedRows.filter(
      (row) => row.calculation?.hasDiscrepancy,
    );

    return {
      totalProducts: rows.length,

      countedProducts: countedRows.length,

      matchingProducts:
        countedRows.length - discrepancyRows.length,

      discrepancyProducts: discrepancyRows.length,

      positiveDiscrepancies: discrepancyRows.filter(
        (row) =>
          (row.calculation?.adjustmentQuantity ?? 0) > 0,
      ).length,

      negativeDiscrepancies: discrepancyRows.filter(
        (row) =>
          (row.calculation?.adjustmentQuantity ?? 0) < 0,
      ).length,
    };
  }, [rows]);

  const formLocked =
    isLoading ||
    isSubmitting ||
    isResolving ||
    retryRequired ||
    recoveryBlocked;

  const allReasonsProvided = rows.every((row) => {
    if (!row.calculation?.hasDiscrepancy) {
      return true;
    }

    const reason = row.entry?.reason.trim() ?? "";

    return (
      reason.length > 0 &&
      reason.length <=
        WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH
    );
  });

  const canSubmit =
    !isLoading &&
    !isSubmitting &&
    !isResolving &&
    !recoveryBlocked &&
    (
      retryRequired
        ? requestRef.current !== null
        : preview !== null &&
          statistics.totalProducts > 0 &&
          statistics.countedProducts ===
            statistics.totalProducts &&
          allReasonsProvided &&
          notes.trim().length <= 2000 &&
          confirmed
    );

  // ==========================================================
  // Update physical count
  // ==========================================================

  function updateCount(
    productId: string,
    countedQuantity: string,
  ) {
    if (formLocked) {
      return;
    }

    setConfirmed(false);

    setEntries((current) => ({
      ...current,

      [productId]: {
        countedQuantity,
        reason: current[productId]?.reason ?? "",
      },
    }));
  }

  // ==========================================================
  // Update discrepancy reason
  // ==========================================================

  function updateReason(
    productId: string,
    reason: string,
  ) {
    if (formLocked) {
      return;
    }

    setConfirmed(false);

    setEntries((current) => ({
      ...current,

      [productId]: {
        countedQuantity:
          current[productId]?.countedQuantity ?? "",

        reason,
      },
    }));
  }

  // ==========================================================
  // Close dialog
  // ==========================================================

  function closeDialog() {
    if (submittingRef.current) {
      return;
    }

    if (requestRef.current) {
      const shouldClose = window.confirm(
        "This reconciliation is awaiting confirmation. " +
          "The original request will remain saved for recovery. " +
          "Close the dialog?",
      );

      if (!shouldClose) {
        return;
      }
    }

    onClose();
  }

  // ==========================================================
  // Confirm reconciliation
  // ==========================================================

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      submittingRef.current ||
      !canSubmit
    ) {
      return;
    }

    submittingRef.current = true;

    setIsSubmitting(true);
    setError(null);

    let request = requestRef.current;

    try {
      // Prepare a new transaction only when no pending
      // transaction already exists.

      if (!request) {
        if (!preview) {
          throw new Error(
            "The reconciliation preview is unavailable.",
          );
        }

        request = {
          warehouseId,

          idempotencyKey: crypto.randomUUID(),

          snapshotToken: preview.snapshot_token,

          notes,

          items: rows.map(({ product, entry, calculation }) => ({
            productId: product.product_id,

            countedQuantity:
              entry?.countedQuantity ?? "",

            reason: calculation?.hasDiscrepancy
              ? entry?.reason ?? ""
              : "",
          })),
        };

        validateWarehouseReconciliationInput(
          request,
          preview,
        );

        // Persist the original request before contacting
        // the server.

        savePendingWarehouseTransaction(
          userId,
          warehouseId,
          {
            type: "reconciliation",
            request,
          },
        );

        requestRef.current = request;

        setRecoveredRequest(request);
      }

      const result =
        await confirmWarehouseReconciliationAction(
          request,
        );

      if (!result.success) {
        setRetryRequired(true);
        setError(result.error);
        return;
      }

      // Clear only the successfully confirmed request.

      clearPendingWarehouseTransaction(
        userId,
        warehouseId,
        request.idempotencyKey,
      );

      requestRef.current = null;

      setRecoveredRequest(null);
      setRetryRequired(false);

      onSuccess(result.id);
    } catch (error) {
      if (requestRef.current) {
        setRetryRequired(true);
      }

      setError(
        error instanceof Error
          ? error.message
          : "Unable to confirm the reconciliation.",
      );
    } finally {
      submittingRef.current = false;

      setIsSubmitting(false);
    }
  }

  // ==========================================================
  // Resolve pending reconciliation
  // ==========================================================

  async function handleResolvePendingTransaction() {
    const request = requestRef.current;

    if (
      submittingRef.current ||
      !retryRequired ||
      !request
    ) {
      return;
    }

    const shouldResolve = window.confirm(
      "The system will check whether this reconciliation " +
        "was already recorded. If it was not recorded, " +
        "the original request will be permanently cancelled. " +
        "Continue?",
    );

    if (!shouldResolve) {
      return;
    }

    submittingRef.current = true;

    setIsResolving(true);
    setError(null);

    try {
      const result =
        await resolveWarehouseReconciliationTransactionAction({
          warehouseId: request.warehouseId,

          idempotencyKey: request.idempotencyKey,

          transactionType: "reconciliation",
        });

      if (!result.success) {
        setError(result.error);
        return;
      }

      clearPendingWarehouseTransaction(
        userId,
        warehouseId,
        request.idempotencyKey,
      );

      requestRef.current = null;

      setRecoveredRequest(null);
      setRetryRequired(false);

      if (result.resolution.status === "recorded") {
        onSuccess(result.resolution.id);
        return;
      }

      window.alert(
        "The pending reconciliation was safely cancelled. " +
          "You can now start a new physical stock reconciliation.",
      );

      onClose();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to establish the reconciliation outcome. " +
            "The original request remains saved.",
      );
    } finally {
      submittingRef.current = false;

      setIsResolving(false);
    }
  }

  // ==========================================================
  // Render
  // ==========================================================

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        closeDialog();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[95vw] max-w-5xl overflow-y-auto rounded-2xl border border-steam-700 bg-steam-900 p-0 text-steam-100 shadow-2xl backdrop:bg-black/60"
    >
      <form onSubmit={handleSubmit}>
        {/* Header */}

        <div className="flex items-start justify-between gap-4 border-b border-steam-700 p-6">
          <div>
            <h2 className="text-xl font-semibold">
              Physical stock reconciliation
            </h2>

            <p className="mt-1 text-sm text-steam-400">
              {preview?.warehouse_name ??
                "Warehouse inventory"}
            </p>
          </div>

          <button
            type="button"
            onClick={closeDialog}
            disabled={isSubmitting || isResolving}
            aria-label="Close reconciliation dialog"
            className="rounded-lg px-3 py-1 text-xl text-steam-400 hover:bg-steam-800 disabled:opacity-50"
          >
            ×
          </button>
        </div>

        {/* Body */}

        <div className="space-y-6 p-6">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
            >
              {error}
            </div>
          )}

          {isLoading && (
            <p className="py-8 text-center text-steam-400">
              Loading reconciliation preview...
            </p>
          )}

          {/* Recovery mode */}

          {retryRequired && recoveredRequest && (
            <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <h3 className="font-medium text-amber-300">
                Pending reconciliation
              </h3>

              <p className="text-sm text-steam-300">
                The original physical counts and transaction
                identifier have been preserved. Retry this
                request without changing its values.
              </p>

              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-steam-400">
                    Products counted
                  </dt>

                  <dd>
                    {recoveredRequest.items.length}
                  </dd>
                </div>

                <div>
                  <dt className="text-steam-400">
                    Transaction reference
                  </dt>

                  <dd className="break-all font-mono text-xs">
                    {recoveredRequest.idempotencyKey}
                  </dd>
                </div>
              </dl>

              {!preview && (
                <div className="space-y-2">
                  {recoveredRequest.items.map((item) => (
                    <div
                      key={item.productId}
                      className="rounded-lg bg-steam-800 p-3 text-sm"
                    >
                      <p className="break-all text-xs text-steam-400">
                        Product: {item.productId}
                      </p>

                      <p className="mt-1">
                        Counted: {item.countedQuantity}
                      </p>

                      {item.reason && (
                        <p className="mt-1 text-steam-300">
                          Reason: {item.reason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Reconciliation preview */}

          {preview && (
            <>
              <div className="rounded-xl border border-steam-700 bg-steam-800/50 p-4 text-sm text-steam-300">
                Count every listed product, including products
                with zero stock. Enter the actual physical
                quantity in its base unit. A reason is required
                whenever the physical count differs from the
                expected balance.
              </div>

              {/* Statistics */}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  {
                    label: "Products",
                    value: statistics.totalProducts,
                    className: "text-steam-100",
                  },
                  {
                    label: "Counted",
                    value: statistics.countedProducts,
                    className: "text-steam-100",
                  },
                  {
                    label: "Matching",
                    value: statistics.matchingProducts,
                    className: "text-emerald-400",
                  },
                  {
                    label: "Discrepancies",
                    value: statistics.discrepancyProducts,
                    className: "text-amber-400",
                  },
                ].map((statistic) => (
                  <div
                    key={statistic.label}
                    className="rounded-xl border border-steam-700 bg-steam-800/50 p-4"
                  >
                    <p className="text-xs text-steam-400">
                      {statistic.label}
                    </p>

                    <p
                      className={`mt-1 text-2xl font-semibold ${statistic.className}`}
                    >
                      {statistic.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Product count rows */}

              <div className="space-y-3">
                {rows.map(({ product, entry, calculation }) => {
                  const hasInvalidCount =
                    Boolean(entry?.countedQuantity.trim()) &&
                    calculation === null;

                  const adjustment =
                    calculation?.adjustmentQuantity;

                  return (
                    <div
                      key={product.product_id}
                      className="rounded-xl border border-steam-700 bg-steam-800/30 p-4"
                    >
                      <div className="grid gap-4 md:grid-cols-4 md:items-start">
                        {/* Product information */}

                        <div>
                          <p className="font-medium">
                            {product.product_name}
                          </p>

                          <p className="mt-1 text-xs text-steam-400">
                            SKU: {product.sku}
                          </p>

                          {product.package_description && (
                            <p className="mt-1 text-xs text-steam-400">
                              {product.package_description}
                            </p>
                          )}

                          {!product.product_is_active && (
                            <p className="mt-2 text-xs text-amber-400">
                              Inactive product
                            </p>
                          )}

                          {!product.assignment_is_active && (
                            <p className="mt-1 text-xs text-amber-400">
                              Inactive or historical assignment
                            </p>
                          )}
                        </div>

                        {/* Expected balance */}

                        <div>
                          <p className="text-xs text-steam-400">
                            Expected stock
                          </p>

                          <p className="mt-2 font-medium">
                            {formatQuantity(
                              product.ledger_balance,
                            )}{" "}
                            {product.base_unit}
                          </p>
                        </div>

                        {/* Physical count */}

                        <div>
                          <label
                            htmlFor={`count-${product.product_id}`}
                            className="text-xs text-steam-400"
                          >
                            Physical count ({product.base_unit})
                          </label>

                          <input
                            id={`count-${product.product_id}`}
                            type="text"
                            inputMode={
                              product.allows_partial_base_unit
                                ? "decimal"
                                : "numeric"
                            }
                            autoComplete="off"
                            value={entry?.countedQuantity ?? ""}
                            disabled={formLocked}
                            onChange={(event) =>
                              updateCount(
                                product.product_id,
                                event.target.value,
                              )
                            }
                            placeholder="Enter count"
                            aria-invalid={hasInvalidCount}
                            className="mt-1 w-full rounded-lg border border-steam-700 bg-steam-900 px-3 py-2 text-sm outline-none focus:border-copper-500 disabled:opacity-60"
                          />

                          {hasInvalidCount && (
                            <p className="mt-1 text-xs text-red-400">
                              Enter a valid physical quantity.
                            </p>
                          )}
                        </div>

                        {/* Difference */}

                        <div>
                          <p className="text-xs text-steam-400">
                            Difference
                          </p>

                          <p
                            className={`mt-2 font-semibold ${
                              adjustment === undefined
                                ? "text-steam-400"
                                : adjustment < 0
                                  ? "text-red-400"
                                  : adjustment > 0
                                    ? "text-emerald-400"
                                    : "text-steam-300"
                            }`}
                          >
                            {adjustment === undefined
                              ? "—"
                              : `${formatSignedQuantity(
                                  adjustment,
                                )} ${product.base_unit}`}
                          </p>
                        </div>
                      </div>

                      {/* Discrepancy reason */}

                      {calculation?.hasDiscrepancy && (
                        <div className="mt-4 border-t border-steam-700 pt-4">
                          <label
                            htmlFor={`reason-${product.product_id}`}
                            className="text-sm font-medium text-amber-300"
                          >
                            Discrepancy reason *
                          </label>

                          <textarea
                            id={`reason-${product.product_id}`}
                            value={entry?.reason ?? ""}
                            disabled={formLocked}
                            maxLength={
                              WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH
                            }
                            rows={2}
                            onChange={(event) =>
                              updateReason(
                                product.product_id,
                                event.target.value,
                              )
                            }
                            placeholder="Explain the stock discrepancy..."
                            className="mt-2 w-full rounded-lg border border-steam-700 bg-steam-900 px-3 py-2 text-sm outline-none focus:border-copper-500 disabled:opacity-60"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Optional notes */}

              <div>
                <label
                  htmlFor="reconciliation-notes"
                  className="text-sm font-medium"
                >
                  Additional notes
                </label>

                <textarea
                  id="reconciliation-notes"
                  value={notes}
                  disabled={formLocked}
                  maxLength={2000}
                  rows={3}
                  onChange={(event) => {
                    setNotes(event.target.value);
                    setConfirmed(false);
                  }}
                  placeholder="Optional reconciliation notes..."
                  className="mt-2 w-full rounded-lg border border-steam-700 bg-steam-900 px-3 py-2 text-sm outline-none focus:border-copper-500 disabled:opacity-60"
                />
              </div>

              {/* Explicit confirmation */}

              <label className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={formLocked}
                  onChange={(event) =>
                    setConfirmed(event.target.checked)
                  }
                  className="mt-1 accent-copper-500"
                />

                <span className="text-sm text-steam-300">
                  I confirm that every listed product has been
                  physically counted and that the submitted
                  quantities and discrepancy reasons are correct.
                  I understand that confirmation creates an
                  immutable reconciliation record and any
                  required inventory movements.
                </span>
              </label>
            </>
          )}
        </div>

        {/* Footer */}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-steam-700 p-6">
          <p className="text-xs text-steam-400">
            {retryRequired
              ? "The original transaction will be retried."
              : "Confirmed reconciliations cannot be edited or deleted."}
          </p>

          <div className="flex flex-wrap gap-3">
            {retryRequired && (
              <button
                type="button"
                onClick={handleResolvePendingTransaction}
                disabled={
                  isSubmitting ||
                  isResolving ||
                  recoveryBlocked
                }
                className="rounded-lg border border-amber-500/40 px-4 py-2 text-sm font-medium text-amber-300 hover:bg-amber-500/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isResolving
                  ? "Resolving..."
                  : "Resolve pending transaction"}
              </button>
            )}
            <button
              type="button"
              onClick={closeDialog}
              disabled={isSubmitting || isResolving}
              className="rounded-lg border border-steam-700 px-4 py-2 text-sm hover:bg-steam-800 disabled:opacity-50"
            >
              {retryRequired ? "Close" : "Cancel"}
            </button>

            <button
              type="submit"
              disabled={!canSubmit}
              className="rounded-lg bg-copper-500 px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting
                ? "Confirming..."
                : retryRequired
                  ? "Retry original reconciliation"
                  : "Confirm reconciliation"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}