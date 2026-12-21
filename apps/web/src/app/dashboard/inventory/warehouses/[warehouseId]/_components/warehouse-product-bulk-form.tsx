"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  bulkAssignWarehouseProductsAction,
} from "../actions";

import {
  MAX_BULK_PRODUCT_ASSIGNMENTS,
  validateBulkAssignWarehouseProducts,
} from "@/lib/inventory/warehouses/warehouse-product.validation";

import type {
  WarehouseCatalogProduct,
} from "@/lib/inventory/warehouses/warehouse-product.types";

type Props = {
  warehouseId: string;
  availableProducts: WarehouseCatalogProduct[];
  onClose: () => void;
  onSuccess: (message: string) => void;
};

const inputClass =
  "w-full rounded-xl border border-latte-200 bg-crema-0 px-3 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500";

export function WarehouseProductBulkForm({
  warehouseId,
  availableProducts,
  onClose,
  onSuccess,
}: Props) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const submittingRef = useRef(false);

  const [search, setSearch] = useState("");

  const [selectedIds, setSelectedIds] =
    useState<Set<string>>(
      () => new Set(),
    );

  const [minimumStockLevel, setMinimumStockLevel] =
    useState("0");

  const [parLevel, setParLevel] =
    useState("0");

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const normalizedSearch =
    search.trim().toLowerCase();

  const filteredProducts =
    availableProducts.filter((product) =>
      product.name
        .toLowerCase()
        .includes(normalizedSearch) ||
      (product.sku ?? "")
        .toLowerCase()
        .includes(normalizedSearch),
    );

  const selectedProducts =
    availableProducts.filter((product) =>
      selectedIds.has(product.id),
    );

  const allowsPartialUnits =
    selectedProducts.length > 0 &&
    selectedProducts.every(
      (product) =>
        product.allows_partial_base_unit,
    );

  const quantityStep =
    allowsPartialUnits ? "0.001" : "1";

  const allFilteredSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((product) =>
      selectedIds.has(product.id),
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

  function toggleProduct(productId: string) {
    const next = new Set(selectedIds);

    if (next.has(productId)) {
      next.delete(productId);
    } else {
      if (
        next.size >=
        MAX_BULK_PRODUCT_ASSIGNMENTS
      ) {
        setError(
          `Select a maximum of ${MAX_BULK_PRODUCT_ASSIGNMENTS} products.`,
        );

        return;
      }

      next.add(productId);
    }

    setSelectedIds(next);
    setError(null);
  }

  function toggleFilteredProducts() {
    const next = new Set(selectedIds);

    if (allFilteredSelected) {
      for (const product of filteredProducts) {
        next.delete(product.id);
      }
    } else {
      for (const product of filteredProducts) {
        next.add(product.id);
      }
    }

    if (
      next.size >
      MAX_BULK_PRODUCT_ASSIGNMENTS
    ) {
      setError(
        `Selection exceeds ${MAX_BULK_PRODUCT_ASSIGNMENTS} products. Narrow your search.`,
      );

      return;
    }

    setSelectedIds(next);
    setError(null);
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    setError(null);

    const input = {
      warehouseId,
      productIds: [...selectedIds],
      minimumStockLevel,
      parLevel,
    };

    try {
      validateBulkAssignWarehouseProducts(
        input,
        availableProducts,
      );
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : "Invalid product configuration.",
      );

      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result =
        await bulkAssignWarehouseProductsAction(
          input,
        );

      if (!result.success) {
        setError(result.error);
        return;
      }

      onSuccess(
        `${input.productIds.length} products assigned successfully.`,
      );
    } catch {
      setError(
        "Unable to assign products. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="warehouse-bulk-product-title"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-latte-200 bg-crema-0 p-0 shadow-xl backdrop:bg-black/40"
    >
      <form onSubmit={handleSubmit}>
        <header className="flex items-start justify-between gap-4 border-b border-latte-200 px-6 py-5">
          <div>
            <h2
              id="warehouse-bulk-product-title"
              className="text-xl font-semibold text-espresso-950"
            >
              Assign multiple products
            </h2>

            <p className="mt-1 text-sm text-steam-400">
              Select products from the
              inventory catalog.
            </p>
          </div>

          <button
            type="button"
            aria-label="Close bulk assignment"
            disabled={isSubmitting}
            onClick={handleClose}
            className="rounded-lg px-3 py-1 text-xl text-steam-400 hover:bg-latte-100"
          >
            ×
          </button>
        </header>

        <div className="space-y-5 px-6 py-6">
          <fieldset
            disabled={isSubmitting}
            className="space-y-5"
          >
            <input
              autoFocus
              aria-label="Search catalog products"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Search product name or SKU..."
              className={inputClass}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium text-espresso-950">
                {selectedIds.size} selected
              </p>

              <button
                type="button"
                onClick={() => {
                  setSelectedIds(new Set());
                  setError(null);
                }}
                className="text-sm text-copper-500 hover:underline"
              >
                Clear selection
              </button>
            </div>

            <div className="overflow-hidden rounded-xl border border-latte-200">
              <label className="flex items-center gap-3 border-b border-latte-200 bg-latte-100 px-4 py-3 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  disabled={
                    filteredProducts.length === 0
                  }
                  onChange={toggleFilteredProducts}
                  className="h-4 w-4 accent-copper-500"
                />

                Select all matching products
              </label>

              <div className="max-h-64 divide-y divide-latte-200 overflow-y-auto">
                {filteredProducts.map(
                  (product) => (
                    <label
                      key={product.id}
                      className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-latte-100"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(
                          product.id,
                        )}
                        onChange={() =>
                          toggleProduct(
                            product.id,
                          )
                        }
                        className="mt-1 h-4 w-4 accent-copper-500"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-espresso-950">
                          {product.name}
                        </p>

                        <p className="mt-1 text-xs text-steam-400">
                          {product.sku ?? "No SKU"}
                          {" · "}
                          {product.base_unit}
                        </p>
                      </div>

                      <span className="text-xs text-steam-400">
                        {product.package_description}
                      </span>
                    </label>
                  ),
                )}

                {filteredProducts.length === 0 && (
                  <p className="px-4 py-8 text-center text-sm text-steam-400">
                    No matching products.
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2">
                <span className="text-sm font-medium">
                  Initial minimum stock
                </span>

                <input
                  required
                  type="number"
                  min={0}
                  step={quantityStep}
                  value={minimumStockLevel}
                  onChange={(event) =>
                    setMinimumStockLevel(
                      event.target.value,
                    )
                  }
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2">
                <span className="text-sm font-medium">
                  Initial target stock
                </span>

                <input
                  required
                  type="number"
                  min={0}
                  step={quantityStep}
                  value={parLevel}
                  onChange={(event) =>
                    setParLevel(
                      event.target.value,
                    )
                  }
                  className={inputClass}
                />
              </label>
            </div>

            <p className="rounded-xl border border-latte-200 bg-latte-100 p-3 text-xs leading-relaxed text-steam-400">
              Initial settings apply to every
              selected product in its own base
              unit. Individual configurations
              can be edited after assignment.
              No physical stock will be added.
            </p>
          </fieldset>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}
        </div>

        <footer className="flex justify-end gap-3 border-t border-latte-200 px-6 py-4">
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
              isSubmitting ||
              selectedIds.size === 0
            }
            className="rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting
              ? "Assigning..."
              : `Assign ${selectedIds.size} products`}
          </button>
        </footer>
      </form>
    </dialog>
  );
}