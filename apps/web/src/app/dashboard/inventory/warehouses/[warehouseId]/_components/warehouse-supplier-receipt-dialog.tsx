"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import {
  WAREHOUSE_STOCK_MAX_DELIVERY_REFERENCE_LENGTH,
  WAREHOUSE_STOCK_MAX_NOTES_LENGTH,
  WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS,
  WAREHOUSE_STOCK_MAX_SUPPLIER_NAME_LENGTH,
} from "@/lib/inventory/warehouses/warehouse-stock.constants";

import {
  calculateWarehouseReceiptQuantity,
  validateWarehouseSupplierReceiptInput,
} from "@/lib/inventory/warehouses/warehouse-stock.validation";

import { parseWarehouseStockQuantity } from "@/lib/inventory/warehouses/warehouse-product.validation";

import type {
  RecordWarehouseSupplierReceiptInput,
  WarehouseStockOverview,
  WarehouseStockProduct,
  WarehouseSupplierReceiptInputItem,
} from "@/lib/inventory/warehouses/warehouse-stock.types";

import {
  recordWarehouseSupplierReceiptAction,
  resolveWarehouseSupplierReceiptAction,
} from "../stock-actions";

import {
  loadPendingWarehouseReceipt,
  savePendingWarehouseReceipt,
  clearPendingWarehouseReceipt,
} from "@/lib/inventory/warehouses/warehouse-receipt-recovery";

import {
  createWarehouseReceiptPackagingSnapshot,
} from "@/lib/inventory/warehouses/warehouse-receipt-packaging";

type Props = {
  data: WarehouseStockOverview;
  userId: string;
  onClose: () => void;
  onSuccess: () => void;
};

const inputClassName =
  "w-full rounded-xl border border-latte-200 bg-white px-4 py-2.5 text-sm text-espresso-950 outline-none transition focus:border-copper-500 disabled:bg-latte-50 disabled:opacity-60";

const labelClassName = "mb-1.5 block text-sm font-medium text-espresso-950";

const quantityFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
});

function formatQuantity(quantity: number): string {
  return quantityFormatter.format(quantity);
}

// ============================================================
// Date helpers
// ============================================================

function toLocalDateTime(date: Date): string {
  const pad = (value: number) =>
    String(value).padStart(2, "0");

  const milliseconds = String(
    date.getMilliseconds(),
  ).padStart(3, "0");

  return (
    `${date.getFullYear()}-` +
    `${pad(date.getMonth() + 1)}-` +
    `${pad(date.getDate())}T` +
    `${pad(date.getHours())}:` +
    `${pad(date.getMinutes())}:` +
    `${pad(date.getSeconds())}.` +
    milliseconds
  );
}

// ============================================================
// Product eligibility
// ============================================================

function isEligibleProduct(product: WarehouseStockProduct): boolean {
  return (
    product.assignment_id !== null &&
    product.assignment_is_active &&
    product.product_is_active
  );
}

// ============================================================
// Quantity preview
// ============================================================

function getReceiptQuantity(
  item: WarehouseSupplierReceiptInputItem,
  product: WarehouseStockProduct,
): number | null {
  try {
    const issueQuantity = parseWarehouseStockQuantity(
      item.issueQuantity.trim() || "0",
      "Package quantity",
      false,
    );

    const looseQuantity = parseWarehouseStockQuantity(
      item.looseQuantity.trim() || "0",
      "Loose quantity",
      product.allows_partial_base_unit,
    );

    if (!product.allows_loose_units && looseQuantity > 0) {
      return null;
    }

    const normalizedQuantity = calculateWarehouseReceiptQuantity(
      issueQuantity,
      looseQuantity,
      product.units_per_issue_unit,
    );

    if (
      !product.allows_partial_base_unit &&
      !Number.isInteger(normalizedQuantity)
    ) {
      return null;
    }

    return normalizedQuantity;
  } catch {
    return null;
  }
}

// ============================================================
// Main component
// ============================================================

export function WarehouseSupplierReceiptDialog({
  data: currentData,
  userId,
  onClose,
  onSuccess,
}: Props) {
  // Preserve the product packaging configuration
  // used when entering supplier receipt quantities.
  //
  // The database rejects outdated packaging
  // snapshots before recording a new receipt.
  const [data] = useState(() => currentData);

  const dialogRef = useRef<HTMLDialogElement>(null);

  const submittingRef = useRef(false);

  const requestRef = useRef<RecordWarehouseSupplierReceiptInput | null>(null);

  const [supplierName, setSupplierName] = useState("");

  const [deliveryReference, setDeliveryReference] = useState("");

  const [receivedAt, setReceivedAt] = useState(() =>
    toLocalDateTime(new Date()),
  );

  const [notes, setNotes] = useState("");

  const [selectedProductId, setSelectedProductId] = useState("");

  const [items, setItems] = useState<WarehouseSupplierReceiptInputItem[]>([]);

  const [error, setError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isResolving, setIsResolving] = useState(false);

  const [retryRequired, setRetryRequired] = useState(false);

  const [
    isRecoveryLoading,
    setIsRecoveryLoading,
  ] = useState(true);

  const [
    recoveryBlocked,
    setRecoveryBlocked,
  ] = useState(false);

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

  useEffect(() => {
    try {
      const pending =
        loadPendingWarehouseReceipt(
          userId,
          data.warehouse_id,
        );

      if (!pending) {
        return;
      }

      requestRef.current = pending;

      setSupplierName(pending.supplierName);
      setDeliveryReference(pending.deliveryReference);

      setReceivedAt(
        toLocalDateTime(
          new Date(pending.receivedAt),
        ),
      );

      setNotes(pending.notes);
      setItems(pending.items);

      setRetryRequired(true);

      setError(
        "A previous supplier receipt was recovered. Retry the original submission to confirm its result.",
      );
    } catch (error) {
      setRecoveryBlocked(true);

      setError(
        error instanceof Error
          ? error.message
          : "Unable to recover the pending receipt.",
      );
    } finally {
      setIsRecoveryLoading(false);
    }
  }, [userId, data.warehouse_id]);

  // ==========================================================
  // Derived state
  // ==========================================================

  const eligibleProducts = data.products.filter(isEligibleProduct);

  const productsById = new Map(
    eligibleProducts.map((product) => [product.product_id, product]),
  );

  const selectedIds = new Set(items.map((item) => item.productId));

  const availableProducts = eligibleProducts.filter(
    (product) => !selectedIds.has(product.product_id),
  );

  const formLocked =
    isSubmitting ||
    isResolving ||
    retryRequired ||
    isRecoveryLoading ||
    recoveryBlocked;

  const validItems = items.every((item) => {
    const product = productsById.get(item.productId);

    if (!product) {
      return false;
    }

    const quantity = getReceiptQuantity(item, product);

    return quantity !== null && quantity > 0;
  });

  const canSubmit =
    !isSubmitting &&
    !isRecoveryLoading &&
    !recoveryBlocked &&
    !isResolving &&
    (retryRequired ||
      (data.is_initialized &&
        data.warehouse_status === "active" &&
        supplierName.trim().length > 0 &&
        receivedAt.trim().length > 0 &&
        items.length > 0 &&
        validItems));

  // ==========================================================
  // Product handlers
  // ==========================================================

  function addProduct() {
    if (
      formLocked ||
      !selectedProductId ||
      !productsById.has(selectedProductId) ||
      selectedIds.has(selectedProductId) ||
      items.length >= WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS
    ) {
      return;
    }

    setItems((current) => [
      ...current,
      {
        productId: selectedProductId,
        issueQuantity: "",
        looseQuantity: "",
      },
    ]);

    setSelectedProductId("");
    setError(null);
  }

  function removeProduct(productId: string) {
    if (formLocked) {
      return;
    }

    setItems((current) =>
      current.filter((item) => item.productId !== productId),
    );

    setError(null);
  }

  function updateQuantity(
    productId: string,
    field: "issueQuantity" | "looseQuantity",
    value: string,
  ) {
    if (formLocked) {
      return;
    }

    setItems((current) =>
      current.map((item) =>
        item.productId === productId
          ? {
              ...item,
              [field]: value,
            }
          : item,
      ),
    );

    setError(null);
  }

  // ==========================================================
  // Close dialog
  // ==========================================================

  function closeDialog() {
    if (
      submittingRef.current ||
      isSubmitting ||
      isResolving
    ) {
      return;
    }

    if (
      retryRequired &&
      !window.confirm(
        "This supplier receipt has not been resolved. " +
          "The original request will remain saved in this browser. " +
          "You can reopen the receipt dialog later to retry or resolve it. " +
          "Do you want to close this dialog?",
      )
    ) {
      return;
    }

    onClose();
  }

  // ==========================================================
  // Record supplier receipt
  // ==========================================================

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (
      submittingRef.current ||
      isRecoveryLoading ||
      recoveryBlocked
    ) {
      return;
    }

    setError(null);

    let request = requestRef.current;

    try {
      if (!request) {
        const receivedDate = new Date(receivedAt);

        if (
          Number.isNaN(receivedDate.getTime())
        ) {
          throw new Error(
            "Enter a valid delivery date and time.",
          );
        }

        request = {
          warehouseId: data.warehouse_id,
          idempotencyKey: crypto.randomUUID(),
          supplierName,
          deliveryReference,
          receivedAt: receivedDate.toISOString(),
          notes,

          items: items.map((item) => {
            const product = data.products.find(
              (product) =>
                product.product_id === item.productId,
            );

            if (!product) {
              throw new Error(
                "A selected product is no longer available. Refresh stock and review the receipt again.",
              );
            }

            return {
              ...item,

              expectedPackaging:
                createWarehouseReceiptPackagingSnapshot(
                  product,
                ),
            };
          }),
        };

        validateWarehouseSupplierReceiptInput(
          request,
          data.products,
          data.initialized_at,
        );
      }

      // Persist before sending anything
      // to the server.

      savePendingWarehouseReceipt(
        userId,
        request,
      );

      requestRef.current = request;
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to prepare the supplier receipt.",
      );

      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result =
        await recordWarehouseSupplierReceiptAction(
          request,
        );

      if (!result.success) {
        setRetryRequired(true);
        setError(result.error);

        return;
      }

      // The database has confirmed success.
      // Remove only the matching request.

      clearPendingWarehouseReceipt(
        userId,
        request.warehouseId,
        request.idempotencyKey,
      );

      requestRef.current = null;

      setRetryRequired(false);

      onSuccess();
    } catch {
      setRetryRequired(true);

      setError(
        "Unable to confirm the supplier receipt. The original request has been preserved. Retry without entering a new delivery.",
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleResolvePendingReceipt() {
    if (
      submittingRef.current ||
      isRecoveryLoading ||
      recoveryBlocked
    ) {
      return;
    }

    const request = requestRef.current;

    if (!request) {
      setError("No pending supplier receipt was found.");
      return;
    }

    const confirmed = window.confirm(
      "The system will check whether this receipt was already recorded. " +
        "If it was not recorded, the original request will be permanently cancelled. " +
        "Do you want to continue?",
    );

    if (!confirmed) {
      return;
    }

    submittingRef.current = true;

    setIsResolving(true);
    setError(null);

    try {
      const result =
        await resolveWarehouseSupplierReceiptAction({
          warehouseId: request.warehouseId,
          idempotencyKey: request.idempotencyKey,
        });

      if (!result.success) {
        setError(result.error);
        return;
      }

      clearPendingWarehouseReceipt(
        userId,
        request.warehouseId,
        request.idempotencyKey,
      );

      requestRef.current = null;

      setRetryRequired(false);

      if (result.resolution.status === "recorded") {
        onSuccess();
        return;
      }

      window.alert(
        "The original request was safely cancelled. " +
          "Warehouse stock will be refreshed. " +
          "Review the current product packaging before recording the receipt again.",
      );

      onClose();
    } catch {
      setError(
        "Unable to confirm the receipt resolution. " +
          "The original request has been preserved. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setIsResolving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="warehouse-receipt-title"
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
              id="warehouse-receipt-title"
              className="text-xl font-semibold text-espresso-950"
            >
              Record supplier receipt
            </h2>

            <p className="mt-1 text-sm text-steam-400">{data.warehouse_name}</p>
          </div>

          <button
            type="button"
            onClick={closeDialog}
            disabled={isSubmitting || isResolving}
            aria-label="Close dialog"
            className="rounded-full px-3 py-1 text-xl text-steam-400 hover:bg-latte-100 disabled:opacity-50"
          >
            ×
          </button>
        </header>

        {/* Scrollable content */}

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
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
              The original receipt request has been preserved. Retry the same
              request if the failure was temporary. Verify the transaction
              before starting a replacement receipt.
            </div>
          )}

          {/* Receipt information */}

          <section className="space-y-4">
            <h3 className="font-semibold text-espresso-950">
              Delivery information
            </h3>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="receipt-supplier-name"
                  className={labelClassName}
                >
                  Supplier name *
                </label>

                <input
                  id="receipt-supplier-name"
                  type="text"
                  required
                  value={supplierName}
                  disabled={formLocked}
                  maxLength={WAREHOUSE_STOCK_MAX_SUPPLIER_NAME_LENGTH}
                  onChange={(event) => {
                    setSupplierName(event.target.value);
                    setError(null);
                  }}
                  placeholder="Enter supplier name"
                  className={inputClassName}
                />
              </div>

              <div>
                <label
                  htmlFor="receipt-delivery-reference"
                  className={labelClassName}
                >
                  Delivery reference
                </label>

                <input
                  id="receipt-delivery-reference"
                  type="text"
                  value={deliveryReference}
                  disabled={formLocked}
                  maxLength={WAREHOUSE_STOCK_MAX_DELIVERY_REFERENCE_LENGTH}
                  onChange={(event) => {
                    setDeliveryReference(event.target.value);
                    setError(null);
                  }}
                  placeholder="Invoice or delivery note"
                  className={inputClassName}
                />
              </div>

              <div>
                <label htmlFor="receipt-received-at" className={labelClassName}>
                  Received date and time *
                </label>

                <input
                  id="receipt-received-at"
                  type="datetime-local"
                  required
                  step={0.001}
                  value={receivedAt}
                  disabled={formLocked}
                  onChange={(event) => {
                    setReceivedAt(event.target.value);
                    setError(null);
                  }}
                  className={inputClassName}
                />

                <p className="mt-1 text-xs text-steam-400">
                  Date and time use your device's local timezone.
                </p>
              </div>
            </div>
          </section>

          {/* Product selection */}

          <section className="space-y-4 border-t border-latte-200 pt-5">
            <div>
              <h3 className="font-semibold text-espresso-950">
                Received products
              </h3>

              <p className="mt-1 text-sm text-steam-400">
                Select actively assigned products and enter the received package
                and loose quantities.
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1">
                <label
                  htmlFor="receipt-product-selection"
                  className={labelClassName}
                >
                  Select product
                </label>

                <select
                  id="receipt-product-selection"
                  value={selectedProductId}
                  disabled={formLocked || availableProducts.length === 0}
                  onChange={(event) => setSelectedProductId(event.target.value)}
                  className={inputClassName}
                >
                  <option value="">Choose a product</option>

                  {availableProducts.map((product) => (
                    <option key={product.product_id} value={product.product_id}>
                      {product.product_name}
                      {" — "}
                      {product.sku}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={addProduct}
                disabled={
                  formLocked ||
                  !selectedProductId ||
                  items.length >= WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS
                }
                className="rounded-full border border-latte-200 px-5 py-2.5 text-sm font-medium text-espresso-950 hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                + Add product
              </button>
            </div>

            {eligibleProducts.length === 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                No actively assigned products are available for supplier
                receipts.
              </div>
            )}

            {items.length === 0 && eligibleProducts.length > 0 && (
              <div className="rounded-xl border border-dashed border-latte-200 p-8 text-center text-sm text-steam-400">
                Select and add the products included in this delivery.
              </div>
            )}

            {/* Receipt product cards */}

            {items.map((item) => {
              const product = productsById.get(item.productId);

              if (!product) {
                return (
                  <div
                    key={item.productId}
                    className="rounded-xl border border-red-200 bg-red-50 p-4"
                  >
                    <p className="text-sm text-red-800">
                      This product is no longer eligible for supplier receipts.
                    </p>

                    <button
                      type="button"
                      disabled={formLocked}
                      onClick={() => removeProduct(item.productId)}
                      className="mt-2 text-sm font-medium text-red-700 underline"
                    >
                      Remove product
                    </button>
                  </div>
                );
              }

              const normalizedQuantity = getReceiptQuantity(item, product);

              const hasEnteredQuantity =
                item.issueQuantity.trim() !== "" ||
                item.looseQuantity.trim() !== "";

              const invalidQuantity =
                hasEnteredQuantity && normalizedQuantity === null;

              const currentStock = product.on_hand_quantity;

              const projectedStock =
                normalizedQuantity === null || currentStock === null
                  ? null
                  : (Math.round(currentStock * 1000) +
                      Math.round(normalizedQuantity * 1000)) /
                    1000;

              return (
                <article
                  key={item.productId}
                  className="space-y-4 rounded-xl border border-latte-200 bg-white p-4"
                >
                  {/* Product heading */}

                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-medium text-espresso-950">
                        {product.product_name}
                      </h4>

                      <p className="mt-1 text-xs text-steam-400">
                        SKU: {product.sku}
                      </p>

                      <p className="mt-1 text-xs text-steam-400">
                        {product.package_description ||
                          `1 ${product.issue_unit} = ${formatQuantity(
                            product.units_per_issue_unit,
                          )} ${product.base_unit}`}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={formLocked}
                      onClick={() => removeProduct(item.productId)}
                      className="text-sm font-medium text-red-700 hover:underline disabled:opacity-50"
                    >
                      Remove
                    </button>
                  </div>

                  {/* Quantity fields */}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`receipt-issue-${item.productId}`}
                        className={labelClassName}
                      >
                        Package quantity ({product.issue_unit})
                      </label>

                      <input
                        id={`receipt-issue-${item.productId}`}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="0"
                        value={item.issueQuantity}
                        disabled={formLocked}
                        onChange={(event) =>
                          updateQuantity(
                            item.productId,
                            "issueQuantity",
                            event.target.value,
                          )
                        }
                        className={inputClassName}
                      />

                      <p className="mt-1 text-xs text-steam-400">
                        Whole packages only
                      </p>
                    </div>

                    {product.allows_loose_units ? (
                      <div>
                        <label
                          htmlFor={`receipt-loose-${item.productId}`}
                          className={labelClassName}
                        >
                          Loose quantity ({product.base_unit})
                        </label>

                        <input
                          id={`receipt-loose-${item.productId}`}
                          type="text"
                          inputMode={
                            product.allows_partial_base_unit
                              ? "decimal"
                              : "numeric"
                          }
                          autoComplete="off"
                          placeholder="0"
                          value={item.looseQuantity}
                          disabled={formLocked}
                          onChange={(event) =>
                            updateQuantity(
                              item.productId,
                              "looseQuantity",
                              event.target.value,
                            )
                          }
                          className={inputClassName}
                        />

                        <p className="mt-1 text-xs text-steam-400">
                          {product.allows_partial_base_unit
                            ? "Partial base units allowed"
                            : "Whole base units only"}
                        </p>
                      </div>
                    ) : (
                      <div className="self-end rounded-lg bg-latte-50 p-3 text-xs text-steam-400">
                        Loose quantities are not allowed for this product.
                      </div>
                    )}
                  </div>

                  {invalidQuantity && (
                    <p className="text-sm text-red-700">
                      Enter a valid quantity according to the product packaging
                      configuration.
                    </p>
                  )}

                  {/* Stock preview */}

                  <div className="grid gap-3 rounded-xl bg-latte-50 p-4 sm:grid-cols-3">
                    <div>
                      <p className="text-xs text-steam-400">Current stock</p>

                      <p className="mt-1 font-semibold tabular-nums text-espresso-950">
                        {currentStock === null
                          ? "—"
                          : formatQuantity(currentStock)}{" "}
                        {product.base_unit}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-steam-400">
                        Received quantity
                      </p>

                      <p className="mt-1 font-semibold tabular-nums text-emerald-700">
                        {normalizedQuantity === null
                          ? "—"
                          : `+${formatQuantity(normalizedQuantity)}`}{" "}
                        {product.base_unit}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-steam-400">Projected stock</p>

                      <p className="mt-1 font-semibold tabular-nums text-espresso-950">
                        {projectedStock === null
                          ? "—"
                          : formatQuantity(projectedStock)}{" "}
                        {product.base_unit}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}

            <p className="text-xs text-steam-400">
              Projected balances are estimates based on the currently displayed
              stock. Final balances are calculated by the database.
            </p>
          </section>

          {/* Notes */}

          <section className="border-t border-latte-200 pt-5">
            <label htmlFor="receipt-notes" className={labelClassName}>
              Notes (optional)
            </label>

            <textarea
              id="receipt-notes"
              rows={3}
              value={notes}
              disabled={formLocked}
              maxLength={WAREHOUSE_STOCK_MAX_NOTES_LENGTH}
              onChange={(event) => {
                setNotes(event.target.value);
                setError(null);
              }}
              placeholder="Additional delivery information..."
              className={inputClassName}
            />

            <p className="mt-1 text-right text-xs text-steam-400">
              {notes.length}/{WAREHOUSE_STOCK_MAX_NOTES_LENGTH}
            </p>
          </section>

          {/* Confirmation information */}

          <div className="rounded-xl border border-latte-200 bg-latte-50 p-4 text-sm leading-6 text-steam-400">
            Recording this receipt will create incoming inventory movements for
            all selected products. Confirmed receipts cannot be edited or
            deleted.
          </div>
        </div>

        {/* Footer */}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-latte-200 bg-white px-6 py-4">
          <p className="text-sm text-steam-400">
            {items.length} selected{" "}
            {items.length === 1 ? "product" : "products"}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            {retryRequired && (
              <button
                type="button"
                onClick={handleResolvePendingReceipt}
                disabled={
                  isSubmitting ||
                  isResolving ||
                  isRecoveryLoading ||
                  recoveryBlocked
                }
                className="rounded-full border border-amber-300
                  bg-amber-50 px-5 py-2.5 text-sm font-medium
                  text-amber-800 transition hover:bg-amber-100
                  disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isResolving
                  ? "Resolving receipt..."
                  : "Resolve pending receipt"}
              </button>
            )}
            
            <button
              type="button"
              onClick={closeDialog}
              disabled={isSubmitting || isResolving}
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
                ? "Recording receipt..."
                : retryRequired
                  ? "Retry receipt"
                  : "Confirm supplier receipt"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
