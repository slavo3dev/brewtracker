"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  recordWarehouseAdjustmentAction,
  resolveWarehouseReconciliationTransactionAction,
} from "../reconciliation-actions";

import {
  calculateWarehouseAdjustment,
  validateWarehouseAdjustmentInput,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.validation";

import {
  parseWarehouseStockQuantity,
} from "@/lib/inventory/warehouses/warehouse-product.validation";

import {
  createWarehouseReceiptPackagingSnapshot,
} from "@/lib/inventory/warehouses/warehouse-receipt-packaging";

import {
  loadPendingWarehouseTransaction,
  savePendingWarehouseTransaction,
  clearPendingWarehouseTransaction,
} from "@/lib/inventory/warehouses/warehouse-reconciliation-recovery";

import {
  WAREHOUSE_ADJUSTMENT_TYPES,
  WAREHOUSE_ADJUSTMENT_LABELS,
  WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.constants";

import type {
  WarehouseAdjustmentType,
  WarehouseAdjustmentCalculation,
  RecordWarehouseAdjustmentInput,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.types";

import type {
  WarehouseStockOverview,
  WarehouseStockProduct,
} from "@/lib/inventory/warehouses/warehouse-stock.types";

type Props = {
  data: WarehouseStockOverview;
  userId: string;
  initialAdjustmentType?: WarehouseAdjustmentType;
  initialProductId?: string;
  onClose: () => void;
  onSuccess: (adjustmentId: string) => void;
};

const quantityFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
});

const ADJUSTMENT_DESCRIPTIONS: Record<
  WarehouseAdjustmentType,
  string
> = {
  positive_adjustment:
    "Increase warehouse stock to correct an inventory discrepancy.",

  negative_adjustment:
    "Decrease warehouse stock to correct an inventory discrepancy.",

  write_off:
    "Remove damaged, expired, lost or otherwise unusable stock.",
};

function formatQuantity(quantity: number): string {
  return quantityFormatter.format(quantity);
}

function formatSignedQuantity(quantity: number): string {
  return `${quantity > 0 ? "+" : ""}${formatQuantity(quantity)}`;
}

// ============================================================
// Product eligibility
// ============================================================

function isEligibleProduct(
  product: WarehouseStockProduct,
  adjustmentType: WarehouseAdjustmentType,
): boolean {
  if (
    product.on_hand_quantity === null ||
    !Number.isFinite(product.on_hand_quantity) ||
    product.on_hand_quantity < 0
  ) {
    return false;
  }

  if (adjustmentType === "positive_adjustment") {
    return (
      product.product_is_active &&
      product.assignment_is_active &&
      product.assignment_id !== null
    );
  }

  // Negative adjustments and write-offs may also be used
  // for inactive or historically assigned products,
  // provided that physical stock remains available.

  return product.on_hand_quantity > 0;
}

// ============================================================
// Adjustment calculation
// ============================================================

function getAdjustmentCalculation(
  product: WarehouseStockProduct | undefined,
  quantity: string,
  adjustmentType: WarehouseAdjustmentType,
): WarehouseAdjustmentCalculation | null {
  if (
    !product ||
    product.on_hand_quantity === null ||
    !quantity.trim()
  ) {
    return null;
  }

  try {
    const parsedQuantity = parseWarehouseStockQuantity(
      quantity,
      "Adjustment quantity",
      product.allows_partial_base_unit,
    );

    return calculateWarehouseAdjustment(
      product.on_hand_quantity,
      parsedQuantity,
      adjustmentType,
    );
  } catch {
    return null;
  }
}

// ============================================================
// Component
// ============================================================

export function WarehouseAdjustmentDialog({
  data: currentData,
  userId,
  initialAdjustmentType = "positive_adjustment",
  initialProductId = "",
  onClose,
  onSuccess,
}: Props) {
  // Preserve the stock and packaging information
  // presented when the adjustment dialog was opened.
  //
  // The database validates this snapshot against
  // the current inventory state before recording
  // a new transaction.
  const [data] = useState(() => currentData);

  const warehouseId = data.warehouse_id;

  const dialogRef = useRef<HTMLDialogElement>(null);

  const submittingRef = useRef(false);

  const requestRef =
    useRef<RecordWarehouseAdjustmentInput | null>(null);

  const [adjustmentType, setAdjustmentType] =
    useState<WarehouseAdjustmentType>(
      initialAdjustmentType,
    );

  const [productId, setProductId] =
    useState(initialProductId);

  const [quantity, setQuantity] = useState("");

  const [reason, setReason] = useState("");

  const [confirmed, setConfirmed] = useState(false);

  const [isRecoveryLoading, setIsRecoveryLoading] =
    useState(true);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [retryRequired, setRetryRequired] =
    useState(false);

  const [recoveryBlocked, setRecoveryBlocked] =
    useState(false);

  const [recoveredRequest, setRecoveredRequest] =
    useState<RecordWarehouseAdjustmentInput | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const [isResolving, setIsResolving] =
    useState(false);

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
  // Restore pending adjustment
  // ==========================================================

  useEffect(() => {
    try {
      const pending = loadPendingWarehouseTransaction(
        userId,
        warehouseId,
      );

      if (!pending) {
        return;
      }

      if (pending.type !== "adjustment") {
        throw new Error(
          "A pending warehouse reconciliation must be resolved first.",
        );
      }

      const request = pending.request;

      requestRef.current = request;

      setRecoveredRequest(request);

      setAdjustmentType(request.adjustmentType);
      setProductId(request.productId);
      setQuantity(request.quantity);
      setReason(request.reason);

      setConfirmed(true);
      setRetryRequired(true);

      setError(
        "A previously submitted warehouse adjustment was recovered. " +
          "Retry the original request to establish its outcome.",
      );
    } catch (error) {
      setRecoveryBlocked(true);

      setError(
        error instanceof Error
          ? error.message
          : "Unable to recover the pending warehouse adjustment.",
      );
    } finally {
      setIsRecoveryLoading(false);
    }
  }, [userId, warehouseId]);

  // ==========================================================
  // Derived state
  // ==========================================================

  const eligibleProducts = useMemo(() => {
    return data.products.filter((product) =>
      isEligibleProduct(product, adjustmentType),
    );
  }, [data.products, adjustmentType]);

  const selectedProduct = eligibleProducts.find(
    (product) => product.product_id === productId,
  );

  const recoveredProduct = recoveredRequest
    ? data.products.find(
        (product) =>
          product.product_id === recoveredRequest.productId,
      )
    : undefined;

  const calculation = useMemo(() => {
    return getAdjustmentCalculation(
      selectedProduct,
      quantity,
      adjustmentType,
    );
  }, [selectedProduct, quantity, adjustmentType]);

  const recoveredCalculation = useMemo(() => {
    if (!recoveredRequest) {
      return null;
    }

    try {
      const parsedQuantity = parseWarehouseStockQuantity(
        recoveredRequest.quantity,
        "Adjustment quantity",
        recoveredRequest.expectedPackaging
          .allows_partial_base_unit,
      );

      return calculateWarehouseAdjustment(
        recoveredRequest.expectedBalance,
        parsedQuantity,
        recoveredRequest.adjustmentType,
      );
    } catch {
      return null;
    }
  }, [recoveredRequest]);

  const displayedCalculation = retryRequired
    ? recoveredCalculation
    : calculation;

  const displayedUnit = retryRequired
    ? recoveredRequest?.expectedPackaging.base_unit
    : selectedProduct?.base_unit;

  const isOperational =
    data.warehouse_status === "active" &&
    data.is_initialized;

  const formLocked =
    isRecoveryLoading ||
    isSubmitting ||
    isResolving ||
    retryRequired ||
    recoveryBlocked;

  const hasValidReason =
    reason.trim().length > 0 &&
    reason.trim().length <=
      WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH;

  const canSubmit =
    !isRecoveryLoading &&
    !isSubmitting &&
    !isResolving &&
    !recoveryBlocked &&
    (
      retryRequired
        ? requestRef.current !== null
        : isOperational &&
          selectedProduct !== undefined &&
          calculation !== null &&
          hasValidReason &&
          confirmed
    );

  // ==========================================================
  // Update adjustment type
  // ==========================================================

  function handleAdjustmentTypeChange(
    nextType: WarehouseAdjustmentType,
  ) {
    if (formLocked) {
      return;
    }

    setAdjustmentType(nextType);

    setConfirmed(false);
    setQuantity("");
    setError(null);

    const currentProduct = data.products.find(
      (product) => product.product_id === productId,
    );

    if (
      !currentProduct ||
      !isEligibleProduct(currentProduct, nextType)
    ) {
      setProductId("");
    }
  }

  // ==========================================================
  // Update selected product
  // ==========================================================

  function handleProductChange(
    nextProductId: string,
  ) {
    if (formLocked) {
      return;
    }

    setProductId(nextProductId);
    setQuantity("");
    setConfirmed(false);
    setError(null);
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
        "This warehouse adjustment is awaiting confirmation. " +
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
  // Submit adjustment
  // ==========================================================

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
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
      if (!request) {
        if (
          !selectedProduct ||
          selectedProduct.on_hand_quantity === null
        ) {
          throw new Error(
            "Select a valid warehouse product.",
          );
        }

        if (!isOperational) {
          throw new Error(
            "The warehouse is not available for stock adjustments.",
          );
        }

        request = {
          warehouseId,

          idempotencyKey: crypto.randomUUID(),

          productId: selectedProduct.product_id,

          adjustmentType,

          quantity,

          expectedBalance:
            selectedProduct.on_hand_quantity,

          expectedPackaging:
            createWarehouseReceiptPackagingSnapshot(
              selectedProduct,
            ),

          reason,
        };

        validateWarehouseAdjustmentInput(
          request,
          selectedProduct,
        );

        // Persist the original request before executing
        // the database transaction.

        savePendingWarehouseTransaction(
          userId,
          warehouseId,
          {
            type: "adjustment",
            request,
          },
        );

        requestRef.current = request;

        setRecoveredRequest(request);
      }

      const result =
        await recordWarehouseAdjustmentAction(
          request,
        );

      if (!result.success) {
        setRetryRequired(true);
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

      onSuccess(result.id);
    } catch (error) {
      if (requestRef.current) {
        setRetryRequired(true);
      }

      setError(
        error instanceof Error
          ? error.message
          : "Unable to record the warehouse adjustment.",
      );
    } finally {
      submittingRef.current = false;

      setIsSubmitting(false);
    }
  }

  // ==========================================================
  // Resolve pending adjustment or write-off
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
      "The system will check whether this stock adjustment " +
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

          transactionType: "adjustment",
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
        "The pending warehouse adjustment was safely cancelled. " +
          "You can now start a new stock adjustment.",
      );

      onClose();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to establish the adjustment outcome. " +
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
      className="fixed inset-0 m-auto max-h-[90dvh] w-[95vw] max-w-2xl overflow-y-auto rounded-2xl border border-steam-700 bg-steam-900 p-0 text-steam-100 shadow-2xl backdrop:bg-black/60"
    >
      <form onSubmit={handleSubmit}>
        {/* Header */}

        <div className="flex items-start justify-between gap-4 border-b border-steam-700 p-6">
          <div>
            <h2 className="text-xl font-semibold">
              {adjustmentType === "write_off"
                ? "Stock write-off"
                : "Warehouse stock adjustment"}
            </h2>

            <p className="mt-1 text-sm text-steam-400">
              {data.warehouse_name}
            </p>
          </div>

          <button
            type="button"
            onClick={closeDialog}
            disabled={isSubmitting || isResolving}
            aria-label="Close adjustment dialog"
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

          {isRecoveryLoading && (
            <p className="py-6 text-center text-steam-400">
              Checking for pending transactions...
            </p>
          )}

          {!isRecoveryLoading &&
            !retryRequired &&
            !isOperational && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300">
                New stock adjustments require an active
                warehouse with initialized inventory.
              </div>
            )}

          {/* Recovery information */}

          {retryRequired && recoveredRequest && (
            <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <h3 className="font-medium text-amber-300">
                Pending warehouse adjustment
              </h3>

              <p className="text-sm text-steam-300">
                The original quantity, expected balance,
                packaging configuration and transaction
                identifier have been preserved.
              </p>

              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-steam-400">
                    Product
                  </dt>

                  <dd className="break-all">
                    {recoveredProduct?.product_name ??
                      recoveredRequest.productId}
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
            </div>
          )}

          {!isRecoveryLoading && !recoveryBlocked && (
            <>
              {/* Adjustment type */}

              <fieldset disabled={formLocked}>
                <legend className="mb-3 text-sm font-medium">
                  Adjustment type
                </legend>

                <div className="space-y-2">
                  {WAREHOUSE_ADJUSTMENT_TYPES.map((type) => (
                    <label
                      key={type}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                        adjustmentType === type
                          ? "border-copper-500 bg-copper-500/10"
                          : "border-steam-700 bg-steam-800/30"
                      } ${formLocked ? "cursor-default opacity-70" : ""}`}
                    >
                      <input
                        type="radio"
                        name="adjustment-type"
                        value={type}
                        checked={adjustmentType === type}
                        onChange={() =>
                          handleAdjustmentTypeChange(type)
                        }
                        className="mt-1 accent-copper-500"
                      />

                      <span>
                        <span className="block text-sm font-medium">
                          {WAREHOUSE_ADJUSTMENT_LABELS[type]}
                        </span>

                        <span className="mt-1 block text-xs text-steam-400">
                          {ADJUSTMENT_DESCRIPTIONS[type]}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {/* Product selection */}

              {!retryRequired && (
                <div>
                  <label
                    htmlFor="adjustment-product"
                    className="text-sm font-medium"
                  >
                    Product *
                  </label>

                  <select
                    id="adjustment-product"
                    value={productId}
                    disabled={formLocked || !isOperational}
                    onChange={(event) =>
                      handleProductChange(event.target.value)
                    }
                    className="mt-2 w-full rounded-lg border border-steam-700 bg-steam-900 px-3 py-2.5 text-sm outline-none focus:border-copper-500 disabled:opacity-60"
                  >
                    <option value="">
                      Select a product
                    </option>

                    {eligibleProducts.map((product) => (
                      <option
                        key={product.product_id}
                        value={product.product_id}
                      >
                        {product.product_name} — {product.sku}
                      </option>
                    ))}
                  </select>

                  {eligibleProducts.length === 0 && (
                    <p className="mt-2 text-sm text-amber-400">
                      No products are eligible for this
                      adjustment type.
                    </p>
                  )}
                </div>
              )}

              {/* Product information */}

              {!retryRequired && selectedProduct && (
                <div className="space-y-2 rounded-xl border border-steam-700 bg-steam-800/50 p-4">
                  <p className="font-medium">
                    {selectedProduct.product_name}
                  </p>

                  <p className="text-xs text-steam-400">
                    SKU: {selectedProduct.sku}
                  </p>

                  {selectedProduct.package_description && (
                    <p className="text-sm text-steam-300">
                      {selectedProduct.package_description}
                    </p>
                  )}

                  <p className="text-sm text-steam-300">
                    Base unit: {selectedProduct.base_unit}
                  </p>

                  {!selectedProduct.product_is_active && (
                    <p className="text-xs text-amber-400">
                      Inactive product
                    </p>
                  )}

                  {!selectedProduct.assignment_is_active && (
                    <p className="text-xs text-amber-400">
                      Inactive or historical assignment
                    </p>
                  )}
                </div>
              )}

              {/* Adjustment quantity */}

              <div>
                <label
                  htmlFor="adjustment-quantity"
                  className="text-sm font-medium"
                >
                  Quantity *
                  {displayedUnit
                    ? ` (${displayedUnit})`
                    : ""}
                </label>

                <input
                  id="adjustment-quantity"
                  type="text"
                  inputMode={
                    (
                      retryRequired
                        ? recoveredRequest?.expectedPackaging
                            .allows_partial_base_unit
                        : selectedProduct?.allows_partial_base_unit
                    )
                      ? "decimal"
                      : "numeric"
                  }
                  autoComplete="off"
                  value={quantity}
                  disabled={
                    formLocked ||
                    !selectedProduct ||
                    !isOperational
                  }
                  onChange={(event) => {
                    setQuantity(event.target.value);
                    setConfirmed(false);
                  }}
                  placeholder="Enter adjustment quantity"
                  className="mt-2 w-full rounded-lg border border-steam-700 bg-steam-900 px-3 py-2.5 text-sm outline-none focus:border-copper-500 disabled:opacity-60"
                />

                {!retryRequired &&
                  selectedProduct &&
                  quantity.trim() &&
                  calculation === null && (
                    <p className="mt-2 text-xs text-red-400">
                      Enter a valid positive quantity within
                      the permitted stock balance and product
                      precision.
                    </p>
                  )}

                {!retryRequired &&
                  selectedProduct &&
                  adjustmentType !== "positive_adjustment" && (
                    <p className="mt-2 text-xs text-steam-400">
                      Maximum available quantity:{" "}
                      {formatQuantity(
                        selectedProduct.on_hand_quantity ?? 0,
                      )}{" "}
                      {selectedProduct.base_unit}
                    </p>
                  )}
              </div>

              {/* Stock calculation */}

              {displayedCalculation && (
                <div className="grid grid-cols-3 gap-3 rounded-xl border border-steam-700 bg-steam-800/50 p-4">
                  <div>
                    <p className="text-xs text-steam-400">
                      {retryRequired
                        ? "Original balance"
                        : "Current stock"}
                    </p>

                    <p className="mt-2 break-words text-lg font-semibold">
                      {formatQuantity(
                        displayedCalculation.previousBalance,
                      )}
                    </p>

                    <p className="text-xs text-steam-400">
                      {displayedUnit}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-steam-400">
                      Adjustment
                    </p>

                    <p
                      className={`mt-2 break-words text-lg font-semibold ${
                        displayedCalculation.adjustmentQuantity > 0
                          ? "text-emerald-400"
                          : "text-red-400"
                      }`}
                    >
                      {formatSignedQuantity(
                        displayedCalculation.adjustmentQuantity,
                      )}
                    </p>

                    <p className="text-xs text-steam-400">
                      {displayedUnit}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-steam-400">
                      {retryRequired
                        ? "Original projected stock"
                        : "Resulting stock"}
                    </p>

                    <p className="mt-2 break-words text-lg font-semibold">
                      {formatQuantity(
                        displayedCalculation.resultingBalance,
                      )}
                    </p>

                    <p className="text-xs text-steam-400">
                      {displayedUnit}
                    </p>
                  </div>
                </div>
              )}

              {/* Reason */}

              <div>
                <label
                  htmlFor="adjustment-reason"
                  className="text-sm font-medium"
                >
                  {adjustmentType === "write_off"
                    ? "Write-off reason *"
                    : "Adjustment reason *"}
                </label>

                <textarea
                  id="adjustment-reason"
                  value={reason}
                  disabled={formLocked}
                  maxLength={
                    WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH
                  }
                  rows={3}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setConfirmed(false);
                  }}
                  placeholder={
                    adjustmentType === "write_off"
                      ? "Describe why the stock is being written off..."
                      : "Explain why the stock balance requires correction..."
                  }
                  className="mt-2 w-full rounded-lg border border-steam-700 bg-steam-900 px-3 py-2 text-sm outline-none focus:border-copper-500 disabled:opacity-60"
                />

                <p className="mt-1 text-right text-xs text-steam-400">
                  {reason.length}/
                  {WAREHOUSE_RECONCILIATION_MAX_REASON_LENGTH}
                </p>
              </div>

              {/* Explicit confirmation */}

              <label className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={formLocked || !isOperational}
                  onChange={(event) =>
                    setConfirmed(event.target.checked)
                  }
                  className="mt-1 accent-copper-500"
                />

                <span className="text-sm text-steam-300">
                  I confirm that the selected product,
                  adjustment quantity and reason are correct.
                  I understand that this operation creates
                  an immutable inventory movement and audit
                  record.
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
              : "Confirmed adjustments cannot be edited or deleted."}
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
              className={`rounded-lg px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${
                adjustmentType === "write_off"
                  ? "bg-red-600"
                  : "bg-copper-500"
              }`}
            >
              {isSubmitting
                ? "Recording..."
                : retryRequired
                  ? "Retry original adjustment"
                  : adjustmentType === "write_off"
                    ? "Confirm write-off"
                    : "Record adjustment"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}