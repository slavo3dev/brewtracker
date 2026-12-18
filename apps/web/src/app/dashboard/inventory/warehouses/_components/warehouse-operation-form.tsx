"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  warehouseOperationAction,
} from "../actions";

import {
  WAREHOUSE_OPERATION_LABELS,
  WAREHOUSE_OPERATION_SUCCESS,
  WAREHOUSE_DELETE_CONFIRMATION,
  WAREHOUSE_REASON_MAX_LENGTH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import {
  validateWarehouseOperation,
} from "@/lib/inventory/warehouses/warehouse.validation";

import type {
  Warehouse,
  WarehouseOperation,
  WarehouseOperationType,
} from "@/lib/inventory/warehouses/warehouse.types";

type Props = {
  warehouse: Warehouse;
  operation: WarehouseOperationType;
  onClose: () => void;
  onSuccess: (message: string) => void;
};

const OPERATION_DESCRIPTIONS: Record<
  WarehouseOperationType,
  string
> = {
  archive:
    "Archiving prevents this warehouse from being used for new operational activities. Existing historical records will be preserved.",

  restore:
    "Restoring makes this warehouse active again and available for eligible operational activities.",

  delete:
    "Permanent deletion cannot be undone. Only archived warehouses without protected dependencies or inventory history can be deleted.",
};

const OPERATION_BUTTON_LABELS: Record<
  WarehouseOperationType,
  string
> = {
  archive: "Archive warehouse",
  restore: "Restore warehouse",
  delete: "Delete permanently",
};

const inputClass =
  "w-full rounded-xl border border-latte-200 bg-crema-0 px-3 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500 disabled:opacity-60";

export function WarehouseOperationForm({
  warehouse,
  operation,
  onClose,
  onSuccess,
}: Props) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const submittingRef = useRef(false);

  const [reason, setReason] = useState("");

  const [confirmation, setConfirmation] =
    useState("");

  const [
    confirmPhysicalStockEmpty,
    setConfirmPhysicalStockEmpty,
  ] = useState(false);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const isDestructive =
    operation === "archive" ||
    operation === "delete";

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

  function buildOperation(): WarehouseOperation {
    const base = {
      warehouseId: warehouse.id,
      reason,
    };

    switch (operation) {
      case "archive":
        return {
          ...base,
          type: "archive",
          confirmPhysicalStockEmpty,
        };

      case "restore":
        return {
          ...base,
          type: "restore",
        };

      case "delete":
        return {
          ...base,
          type: "delete",
          confirmation,
        };
    }
  }

  const canSubmit =
    reason.trim().length > 0 &&
    reason.trim().length <=
      WAREHOUSE_REASON_MAX_LENGTH &&
    (
      operation !== "archive" ||
      confirmPhysicalStockEmpty
    ) &&
    (
      operation !== "delete" ||
      confirmation ===
        WAREHOUSE_DELETE_CONFIRMATION
    );

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    setError(null);

    let input: WarehouseOperation;

    try {
      input = validateWarehouseOperation(
        buildOperation(),
      );
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : "Invalid warehouse operation.",
      );

      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result =
        await warehouseOperationAction(input);

      if (!result.success) {
        setError(result.error);
        return;
      }

      onSuccess(
        WAREHOUSE_OPERATION_SUCCESS[operation],
      );
    } catch {
      setError(
        "Unable to complete warehouse operation. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="warehouse-operation-title"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-latte-200 bg-crema-0 p-0 shadow-xl backdrop:bg-black/40"
    >
      <form onSubmit={handleSubmit}>
        {/* Header */}

        <header className="flex items-start justify-between gap-4 border-b border-latte-200 px-6 py-5">
          <div>
            <h2
              id="warehouse-operation-title"
              className="text-xl font-semibold text-espresso-950"
            >
              {
                WAREHOUSE_OPERATION_LABELS[
                  operation
                ]
              }
            </h2>

            <p className="mt-1 text-sm text-steam-400">
              Confirm warehouse lifecycle operation.
            </p>
          </div>

          <button
            type="button"
            aria-label="Close confirmation"
            disabled={isSubmitting}
            onClick={handleClose}
            className="rounded-lg px-3 py-1 text-xl text-steam-400 hover:bg-latte-100 disabled:opacity-40"
          >
            ×
          </button>
        </header>

        {/* Content */}

        <div className="space-y-5 px-6 py-6">
          <div className="rounded-xl border border-latte-200 bg-latte-100 p-4">
            <p className="font-medium text-espresso-950">
              {warehouse.name}
            </p>

            <p className="mt-1 text-xs text-steam-400">
              {warehouse.code}
              {" · "}
              {warehouse.region ??
                "Region not assigned"}
            </p>
          </div>

          <p className="text-sm leading-relaxed text-steam-400">
            {OPERATION_DESCRIPTIONS[operation]}
          </p>

          {operation === "archive" && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-medium text-amber-900">
                Before archiving
              </p>

              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-amber-800">
                <li>
                  Remove assigned machines.
                </li>

                <li>
                  Resolve active routes and
                  route templates.
                </li>

                <li>
                  Close open driver shifts.
                </li>

                <li>
                  Resolve pending inventory
                  operations.
                </li>

                <li>
                  Ensure no stock remains.
                </li>
              </ul>
            </div>
          )}

          {operation === "delete" && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm font-medium text-red-800">
                This action is irreversible.
              </p>

              <p className="mt-2 text-xs leading-relaxed text-red-700">
                The warehouse and eligible product
                configurations will be removed.
                Warehouse audit history will be
                preserved.
              </p>
            </div>
          )}

          {/* Reason */}

          <label className="block space-y-2">
            <span className="text-sm font-medium text-espresso-950">
              Reason
              <span className="ml-1 text-red-600">
                *
              </span>
            </span>

            <textarea
              autoFocus
              required
              rows={3}
              maxLength={
                WAREHOUSE_REASON_MAX_LENGTH
              }
              disabled={isSubmitting}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setError(null);
              }}
              placeholder="Explain why this operation is required..."
              className={`${inputClass} resize-y`}
            />

            <span className="block text-right text-xs text-steam-400">
              {reason.length}/
              {WAREHOUSE_REASON_MAX_LENGTH}
            </span>
          </label>

          {/* Physical stock confirmation */}

          {operation === "archive" && (
            <label className="flex items-start gap-3 rounded-xl border border-latte-200 p-4">
              <input
                type="checkbox"
                required
                checked={
                  confirmPhysicalStockEmpty
                }
                disabled={isSubmitting}
                onChange={(event) => {
                  setConfirmPhysicalStockEmpty(
                    event.target.checked,
                  );

                  setError(null);
                }}
                className="mt-0.5 h-4 w-4 accent-copper-500"
              />

              <span className="text-sm leading-relaxed text-espresso-950">
                I confirm that the warehouse has
                been physically checked and no
                inventory stock remains.
              </span>
            </label>
          )}

          {/* Permanent deletion confirmation */}

          {operation === "delete" && (
            <label className="block space-y-2">
              <span className="text-sm font-medium text-espresso-950">
                Type{" "}
                <strong>
                  {WAREHOUSE_DELETE_CONFIRMATION}
                </strong>{" "}
                to confirm.
              </span>

              <input
                required
                autoComplete="off"
                spellCheck={false}
                disabled={isSubmitting}
                value={confirmation}
                onChange={(event) => {
                  setConfirmation(
                    event.target.value,
                  );

                  setError(null);
                }}
                placeholder={
                  WAREHOUSE_DELETE_CONFIRMATION
                }
                className={inputClass}
              />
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

        {/* Footer */}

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
            className={`rounded-full px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${
              isDestructive
                ? "bg-red-600"
                : "bg-copper-500"
            }`}
          >
            {isSubmitting
              ? "Processing..."
              : OPERATION_BUTTON_LABELS[
                  operation
                ]}
          </button>
        </footer>
      </form>
    </dialog>
  );
}