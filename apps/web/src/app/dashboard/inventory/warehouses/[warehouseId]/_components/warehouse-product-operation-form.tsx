"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  warehouseProductOperationAction,
} from "../actions";

import {
  WAREHOUSE_REASON_MAX_LENGTH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import {
  validateWarehouseProductOperation,
} from "@/lib/inventory/warehouses/warehouse-product.validation";

import type {
  AssignedWarehouseProduct,
  WarehouseProductOperation,
  WarehouseProductOperationType,
} from "@/lib/inventory/warehouses/warehouse-product.types";

type Props = {
  warehouseId: string;
  assignment: AssignedWarehouseProduct;
  operation: WarehouseProductOperationType;
  onClose: () => void;
  onSuccess: (message: string) => void;
};

const OPERATION_CONFIG = {
  activate: {
    title: "Activate product assignment",
    description:
      "Make this product assignment active again.",
    button: "Activate product",
    success:
      "Product assignment activated successfully.",
  },

  deactivate: {
    title: "Deactivate product assignment",
    description:
      "Deactivate this product while preserving its configuration and inventory history.",
    button: "Deactivate product",
    success:
      "Product assignment deactivated successfully.",
  },

  remove: {
    title: "Remove product assignment",
    description:
      "Permanently remove this warehouse-specific product configuration. The global inventory product will not be deleted.",
    button: "Remove assignment",
    success:
      "Product assignment removed successfully.",
  },
} as const;

export function WarehouseProductOperationForm({
  warehouseId,
  assignment,
  operation,
  onClose,
  onSuccess,
}: Props) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const submittingRef = useRef(false);

  const [reason, setReason] = useState("");

  const [
    confirmPhysicalStockEmpty,
    setConfirmPhysicalStockEmpty,
  ] = useState(false);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const config =
    OPERATION_CONFIG[operation];

  const requiresEmptyStock =
    operation !== "activate";

  const canSubmit =
    reason.trim().length > 0 &&
    reason.trim().length <=
      WAREHOUSE_REASON_MAX_LENGTH &&
    (
      !requiresEmptyStock ||
      confirmPhysicalStockEmpty
    );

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

  function handleClose() {
    if (!submittingRef.current) {
      onClose();
    }
  }

  function buildOperation():
    WarehouseProductOperation {
    const base = {
      warehouseId,
      assignmentId: assignment.id,
      reason,
    };

    if (operation === "activate") {
      return {
        ...base,
        type: "activate",
      };
    }

    return {
      ...base,
      type: operation,
      confirmPhysicalStockEmpty,
    };
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    setError(null);

    let input: WarehouseProductOperation;

    try {
      input =
        validateWarehouseProductOperation(
          buildOperation(),
        );
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : "Invalid product operation.",
      );

      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result =
        await warehouseProductOperationAction(
          input,
        );

      if (!result.success) {
        setError(result.error);
        return;
      }

      onSuccess(config.success);
    } catch {
      setError(
        "Unable to complete product operation. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="warehouse-product-operation-title"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-latte-200 bg-crema-0 p-0 shadow-xl backdrop:bg-black/40"
    >
      <form onSubmit={handleSubmit}>
        <header className="flex items-start justify-between gap-4 border-b border-latte-200 px-6 py-5">
          <h2
            id="warehouse-product-operation-title"
            className="text-xl font-semibold text-espresso-950"
          >
            {config.title}
          </h2>

          <button
            type="button"
            aria-label="Close confirmation"
            disabled={isSubmitting}
            onClick={handleClose}
            className="rounded-lg px-3 py-1 text-xl text-steam-400 hover:bg-latte-100"
          >
            ×
          </button>
        </header>

        <div className="space-y-5 px-6 py-6">
          <div className="rounded-xl border border-latte-200 bg-latte-100 p-4">
            <p className="font-medium text-espresso-950">
              {assignment.product.name}
            </p>

            <p className="mt-1 text-xs text-steam-400">
              {assignment.product.sku ?? "No SKU"}
            </p>
          </div>

          <p className="text-sm leading-relaxed text-steam-400">
            {config.description}
          </p>

          {operation === "remove" && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              This action cannot be undone.
              Assignments with protected inventory
              history cannot be removed.
            </div>
          )}

          <label className="block space-y-2">
            <span className="text-sm font-medium text-espresso-950">
              Reason *
            </span>

            <textarea
              autoFocus
              required
              rows={3}
              disabled={isSubmitting}
              maxLength={
                WAREHOUSE_REASON_MAX_LENGTH
              }
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setError(null);
              }}
              placeholder="Explain why this operation is required..."
              className="w-full rounded-xl border border-latte-200 bg-crema-0 px-3 py-2.5 text-sm outline-none focus:border-copper-500"
            />

            <span className="block text-right text-xs text-steam-400">
              {reason.length}/
              {WAREHOUSE_REASON_MAX_LENGTH}
            </span>
          </label>

          {requiresEmptyStock && (
            <label className="flex items-start gap-3 rounded-xl border border-latte-200 p-4">
              <input
                required
                type="checkbox"
                disabled={isSubmitting}
                checked={
                  confirmPhysicalStockEmpty
                }
                onChange={(event) => {
                  setConfirmPhysicalStockEmpty(
                    event.target.checked,
                  );

                  setError(null);
                }}
                className="mt-1 h-4 w-4 accent-copper-500"
              />

              <span className="text-sm leading-relaxed">
                I confirm that this product has
                been physically checked and no
                stock remains in the warehouse.
              </span>
            </label>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap justify-end gap-3 border-t border-latte-200 px-6 py-4">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleClose}
            className="rounded-full border border-latte-200 px-5 py-2.5 text-sm font-medium disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={
              isSubmitting || !canSubmit
            }
            className={`rounded-full px-5 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 ${
              requiresEmptyStock
                ? "bg-red-600"
                : "bg-copper-500"
            }`}
          >
            {isSubmitting
              ? "Processing..."
              : config.button}
          </button>
        </footer>
      </form>
    </dialog>
  );
}