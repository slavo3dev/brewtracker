"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  assignWarehouseProductAction,
  updateWarehouseProductAction,
} from "../actions";

import {
  validateAssignWarehouseProduct,
  validateUpdateWarehouseProduct,
} from "@/lib/inventory/warehouses/warehouse-product.validation";

import type {
  WarehouseCatalogProduct,
  AssignWarehouseProductInput,
  AssignedWarehouseProduct,
} from "@/lib/inventory/warehouses/warehouse-product.types";

type Props = {
  warehouseId: string;
  availableProducts: WarehouseCatalogProduct[];
  assignment?: AssignedWarehouseProduct;
  onClose: () => void;
  onSuccess: (message: string) => void;
};

const inputClass =
  "w-full rounded-xl border border-latte-200 bg-crema-0 px-3 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500 disabled:opacity-60";

export function WarehouseProductForm({
  warehouseId,
  availableProducts,
  assignment,
  onClose,
  onSuccess,
}: Props) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const submittingRef = useRef(false);

  const [search, setSearch] = useState("");

  const isEditing = Boolean(assignment);

  const [values, setValues] =
    useState<AssignWarehouseProductInput>({
      warehouseId,

      productId:
        assignment?.product_id ?? "",

      minimumStockLevel:
        String(
          assignment?.minimum_stock_level ?? 0,
        ),

      parLevel:
        String(assignment?.par_level ?? 0),

      displayOrder:
        String(assignment?.display_order ?? 0),
    });

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const selectedProduct =
    assignment?.product ??
    availableProducts.find(
      (product) =>
        product.id === values.productId,
    );

  const normalizedSearch =
    search.trim().toLowerCase();

  const filteredProducts =
    availableProducts.filter((product) => {
      if (product.id === values.productId) {
        return true;
      }

      return (
        product.name
          .toLowerCase()
          .includes(normalizedSearch) ||
        (product.sku ?? "")
          .toLowerCase()
          .includes(normalizedSearch)
      );
    });

  const quantityStep =
    selectedProduct?.allows_partial_base_unit
      ? "0.001"
      : "1";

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

  function updateField(
    field: keyof AssignWarehouseProductInput,
    value: string,
  ) {
    setValues((previous) => ({
      ...previous,
      [field]: value,
    }));

    setError(null);
  }

  function handleProductChange(
    productId: string,
  ) {
    setValues((previous) => ({
      ...previous,
      productId,
      minimumStockLevel: "0",
      parLevel: "0",
    }));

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

    if (!selectedProduct) {
      setError("Select a product.");
      return;
    }

    const updateInput = assignment
      ? {
          warehouseId,
          assignmentId: assignment.id,
          minimumStockLevel:
            values.minimumStockLevel,
          parLevel: values.parLevel,
          displayOrder: values.displayOrder,
        }
      : null;

    try {
      if (updateInput) {
        validateUpdateWarehouseProduct(
          updateInput,
          selectedProduct,
        );
      } else {
        validateAssignWarehouseProduct(
          values,
          selectedProduct,
        );
      }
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
      const result = updateInput
        ? await updateWarehouseProductAction(
            updateInput,
          )
        : await assignWarehouseProductAction(
            values,
          );

      if (!result.success) {
        setError(result.error);
        return;
      }

      onSuccess(
        isEditing
          ? "Product configuration updated successfully."
          : "Product assigned successfully.",
      );
    } catch {
      setError(
        "Unable to save product configuration. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="warehouse-product-form-title"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-latte-200 bg-crema-0 p-0 shadow-xl backdrop:bg-black/40"
    >
      <form onSubmit={handleSubmit}>
        {/* Header */}

        <header className="flex items-start justify-between gap-4 border-b border-latte-200 px-6 py-5">
          <div>
            <h2
              id="warehouse-product-form-title"
              className="text-xl font-semibold text-espresso-950"
            >
              {isEditing
                ? "Edit product configuration"
                : "Assign product"}
            </h2>

            <p className="mt-1 text-sm text-steam-400">
              {isEditing
                ? "Update warehouse-specific stock requirements."
                : "Select an inventory product and configure its warehouse stock levels."}
            </p>
          </div>

          <button
            type="button"
            aria-label="Close product form"
            disabled={isSubmitting}
            onClick={handleClose}
            className="rounded-lg px-3 py-1 text-xl text-steam-400 hover:bg-latte-100 disabled:opacity-40"
          >
            ×
          </button>
        </header>

        {/* Form content */}

        <div className="space-y-6 px-6 py-6">
          <fieldset
            disabled={isSubmitting}
            className="space-y-5"
          >
            {!isEditing && (
              <>
                {/* Product selection */}

                <label className="block space-y-2">
                  <span className="text-sm font-medium text-espresso-950">
                    Search catalog
                  </span>

                  <input
                    autoFocus
                    value={search}
                    onChange={(event) =>
                      setSearch(event.target.value)
                    }
                    placeholder="Search product name or SKU..."
                    className={inputClass}
                  />
                </label>

                <label className="block space-y-2">
                  <span className="text-sm font-medium text-espresso-950">
                    Product *
                  </span>

                  <select
                    required
                    value={values.productId}
                    onChange={(event) =>
                      handleProductChange(
                        event.target.value,
                      )
                    }
                    className={inputClass}
                  >
                    <option value="">
                      Select product
                    </option>

                    {filteredProducts.map(
                      (product) => (
                        <option
                          key={product.id}
                          value={product.id}
                        >
                          {product.name}
                          {product.sku
                            ? ` (${product.sku})`
                            : ""}
                        </option>
                      ),
                    )}
                  </select>

                  {filteredProducts.length === 0 && (
                    <p className="text-xs text-steam-400">
                      No available products match
                      your search.
                    </p>
                  )}
                </label>
             </>
            )}

            {isEditing && selectedProduct && (
              <div className="rounded-xl border border-latte-200 bg-latte-100 p-4">
                <p className="text-xs text-steam-400">
                  Product
                </p>

                <p className="mt-1 font-medium text-espresso-950">
                  {selectedProduct.name}
                </p>

                <p className="mt-1 text-xs text-steam-400">
                  {selectedProduct.sku ?? "No SKU"}
                </p>

                {!selectedProduct.is_active && (
                  <p className="mt-2 text-xs text-amber-700">
                    Catalog product is inactive.
                  </p>
                )}
              </div>
            )}

            {/* Packaging information */}

            {selectedProduct && (
              <section className="space-y-3 rounded-xl border border-latte-200 bg-latte-100 p-4">
                <h3 className="text-sm font-semibold text-espresso-950">
                  Product packaging
                </h3>

                <dl className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <dt className="text-xs text-steam-400">
                      Base unit
                    </dt>

                    <dd className="mt-1 font-medium">
                      {selectedProduct.base_unit}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-steam-400">
                      Issue unit
                    </dt>

                    <dd className="mt-1 font-medium">
                      {selectedProduct.issue_unit}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-steam-400">
                      Units per package
                    </dt>

                    <dd className="mt-1 font-medium">
                      {
                        selectedProduct
                          .units_per_issue_unit
                      }
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-steam-400">
                      Partial base units
                    </dt>

                    <dd className="mt-1 font-medium">
                      {selectedProduct
                        .allows_partial_base_unit
                        ? "Allowed"
                        : "Not allowed"}
                    </dd>
                  </div>
                </dl>

                {selectedProduct.package_description && (
                  <p className="text-xs text-steam-400">
                    {
                      selectedProduct
                        .package_description
                    }
                  </p>
                )}
              </section>
            )}

            {/* Stock configuration */}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2">
                <span className="text-sm font-medium text-espresso-950">
                  Minimum stock *
                  {selectedProduct &&
                    ` (${selectedProduct.base_unit})`}
                </span>

                <input
                  required
                  type="number"
                  min={0}
                  step={quantityStep}
                  disabled={!selectedProduct}
                  value={
                    values.minimumStockLevel
                  }
                  onChange={(event) =>
                    updateField(
                      "minimumStockLevel",
                      event.target.value,
                    )
                  }
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2">
                <span className="text-sm font-medium text-espresso-950">
                  Target stock *
                  {selectedProduct &&
                    ` (${selectedProduct.base_unit})`}
                </span>

                <input
                  required
                  type="number"
                  min={0}
                  step={quantityStep}
                  disabled={!selectedProduct}
                  value={values.parLevel}
                  onChange={(event) =>
                    updateField(
                      "parLevel",
                      event.target.value,
                    )
                  }
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2">
                <span className="text-sm font-medium text-espresso-950">
                  Display order *
                </span>

                <input
                  required
                  type="number"
                  min={0}
                  step={1}
                  value={values.displayOrder}
                  onChange={(event) =>
                    updateField(
                      "displayOrder",
                      event.target.value,
                    )
                  }
                  className={inputClass}
                />
              </label>
            </div>

            <div className="rounded-xl border border-latte-200 bg-latte-100 p-3 text-xs leading-relaxed text-steam-400">
              Stock levels are configured in base
              units. Assigning a product does not
              add physical stock or create an
              inventory movement.
            </div>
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

        {/* Footer */}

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
              !selectedProduct
            }
            className="rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting
              ? "Saving..."
              : isEditing
                ? "Save changes"
                : "Assign product"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}