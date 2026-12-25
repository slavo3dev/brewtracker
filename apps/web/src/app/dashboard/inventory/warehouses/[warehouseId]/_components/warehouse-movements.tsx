"use client";

import {
  useState,
  useTransition,
} from "react";

import { useRouter } from "next/navigation";

import {
  WAREHOUSES_PATH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import {
  DEFAULT_WAREHOUSE_MOVEMENT_FILTERS,
  WAREHOUSE_MOVEMENT_TYPE_OPTIONS,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.constants";

import {
  buildWarehouseMovementsSearchParams,
} from "@/lib/inventory/warehouses/warehouse-details-search-params";

import type {
  WarehouseMovement,
  WarehouseMovementFilters,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.types";

import type {
  WarehouseStockProduct,
} from "@/lib/inventory/warehouses/warehouse-stock.types";

import {
  WarehouseMovementsTable,
} from "./warehouse-movements-table";

import {
  WarehouseReconciliationDetailsDialog,
} from "./warehouse-reconciliation-details-dialog";

type Props = {
  warehouseId: string;

  products: WarehouseStockProduct[];

  filters: WarehouseMovementFilters;

  data: {
    warehouse_id: string;
    page: number;
    page_size: number;
    total_count: number;
    items: WarehouseMovement[];
  };
};

export function WarehouseMovements({
  warehouseId,
  products,
  filters,
  data,
}: Props) {
  const router = useRouter();

  const [isPending, startTransition] =
    useTransition();

  const [draftFilters, setDraftFilters] =
    useState<WarehouseMovementFilters>(filters);

  const [
    selectedReconciliationId,
    setSelectedReconciliationId,
  ] = useState<string | null>(null);

  // ==========================================================
  // Derived state
  // ==========================================================

  const totalPages = Math.max(
    1,
    Math.ceil(
      data.total_count / data.page_size,
    ),
  );

  const hasInvalidDateRange =
    draftFilters.dateFrom !== "" &&
    draftFilters.dateTo !== "" &&
    draftFilters.dateFrom >
      draftFilters.dateTo;

  const hasFilters =
    filters.productId !== "all" ||
    filters.movementType !== "all" ||
    filters.dateFrom !== "" ||
    filters.dateTo !== "";

  const hasSelectedProduct =
    products.some(
      (product) =>
        product.product_id ===
        draftFilters.productId,
    );

  const firstVisibleItem =
    data.items.length > 0
      ? (data.page - 1) *
          data.page_size +
        1
      : 0;

  const lastVisibleItem =
    data.items.length > 0
      ? firstVisibleItem +
        data.items.length -
        1
      : 0;

  // ==========================================================
  // URL navigation
  // ==========================================================

  function navigate(
    nextFilters: WarehouseMovementFilters,
  ) {
    const params =
      buildWarehouseMovementsSearchParams(
        nextFilters,
      );

    startTransition(() => {
      router.push(
        `${WAREHOUSES_PATH}/${warehouseId}?${params.toString()}`,
        {
          scroll: false,
        },
      );
    });
  }

  function applyFilters(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (
      hasInvalidDateRange ||
      isPending
    ) {
      return;
    }

    navigate({
      ...draftFilters,
      page: 1,
    });
  }

  function clearFilters() {
    const nextFilters = {
      ...DEFAULT_WAREHOUSE_MOVEMENT_FILTERS,
    };

    setDraftFilters(nextFilters);

    navigate(nextFilters);
  }

  function changePage(page: number) {
    if (isPending) {
      return;
    }

    navigate({
      ...filters,

      page: Math.min(
        Math.max(page, 1),
        totalPages,
      ),
    });
  }

  function refreshMovements() {
    startTransition(() => {
      router.refresh();
    });
  }

  // ==========================================================
  // Render
  // ==========================================================

  return (
    <section
      className="space-y-6"
      aria-busy={isPending}
    >
      {/* Header */}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-espresso-950">
            Inventory movements
          </h2>

          <p className="mt-1 text-sm text-steam-400">
            Complete history of incoming and outgoing
            warehouse inventory transactions.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshMovements}
          disabled={isPending}
          className="rounded-full border border-latte-200 bg-white px-4 py-2.5 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending
            ? "Loading..."
            : "Refresh movements"}
        </button>
      </header>

      {/* Filters */}

      <form
        onSubmit={applyFilters}
        className="space-y-4 rounded-2xl border border-latte-200 bg-white p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* Product filter */}

          <div>
            <label
              htmlFor="movement-product"
              className="mb-1.5 block text-xs font-medium text-steam-400"
            >
              Product
            </label>

            <select
              id="movement-product"
              value={draftFilters.productId}
              disabled={isPending}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,

                  productId:
                    event.target.value,
                }))
              }
              className="w-full rounded-xl border border-latte-200 bg-white px-3 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500"
            >
              <option value="all">
                All products
              </option>

              {draftFilters.productId !== "all" &&
                !hasSelectedProduct && (
                  <option
                    value={draftFilters.productId}
                  >
                    Selected historical product
                  </option>
                )}

              {products.map((product) => (
                <option
                  key={product.product_id}
                  value={product.product_id}
                >
                  {product.product_name}
                  {" — "}
                  {product.sku ?? "No SKU"}
                </option>
              ))}
            </select>
          </div>

          {/* Movement type filter */}

          <div>
            <label
              htmlFor="movement-type"
              className="mb-1.5 block text-xs font-medium text-steam-400"
            >
              Movement type
            </label>

            <select
              id="movement-type"
              value={draftFilters.movementType}
              disabled={isPending}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,

                  movementType:
                    event.target
                      .value as WarehouseMovementFilters["movementType"],
                }))
              }
              className="w-full rounded-xl border border-latte-200 bg-white px-3 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500"
            >
              {WAREHOUSE_MOVEMENT_TYPE_OPTIONS.map(
                (option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ),
              )}
            </select>
          </div>

          {/* Start date */}

          <div>
            <label
              htmlFor="movement-date-from"
              className="mb-1.5 block text-xs font-medium text-steam-400"
            >
              From date (UTC)
            </label>

            <input
              id="movement-date-from"
              type="date"
              value={draftFilters.dateFrom}
              disabled={isPending}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,

                  dateFrom:
                    event.target.value,
                }))
              }
              className="w-full rounded-xl border border-latte-200 bg-white px-3 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500"
            />
          </div>

          {/* End date */}

          <div>
            <label
              htmlFor="movement-date-to"
              className="mb-1.5 block text-xs font-medium text-steam-400"
            >
              To date (UTC)
            </label>

            <input
              id="movement-date-to"
              type="date"
              value={draftFilters.dateTo}
              disabled={isPending}
              onChange={(event) =>
                setDraftFilters((current) => ({
                  ...current,

                  dateTo:
                    event.target.value,
                }))
              }
              className="w-full rounded-xl border border-latte-200 bg-white px-3 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500"
            />
          </div>
        </div>

        {hasInvalidDateRange && (
          <p
            role="alert"
            className="text-sm text-red-700"
          >
            The start date cannot be after the end date.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={
              isPending ||
              hasInvalidDateRange
            }
            className="rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Apply filters
          </button>

          <button
            type="button"
            onClick={clearFilters}
            disabled={isPending}
            className="rounded-full border border-latte-200 px-4 py-2.5 text-sm font-medium text-steam-400 transition hover:bg-latte-50 disabled:opacity-50"
          >
            Clear filters
          </button>

          {hasFilters && (
            <span className="text-xs text-steam-400">
              Filters applied
            </span>
          )}
        </div>
      </form>

      {/* Ledger information */}

      <p className="text-xs leading-5 text-steam-400">
        Positive quantities represent incoming stock.
        Negative quantities represent outgoing stock.
        Quantities are displayed in the historical base
        units recorded with each movement.
        All dates and times are displayed in UTC.
      </p>

      {/* Movement ledger */}

      <WarehouseMovementsTable
        movements={data.items}
        onViewReconciliation={
          setSelectedReconciliationId
        }
      />

      {/* Pagination */}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-steam-400">
          {data.items.length === 0
            ? `Showing 0 movements of ${data.total_count}`
            : `Showing ${firstVisibleItem}–${lastVisibleItem} of ${data.total_count} movements`}
        </p>

        {(totalPages > 1 ||
          data.page > 1) && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={
                isPending ||
                data.page <= 1
              }
              onClick={() =>
                changePage(data.page - 1)
              }
              className="rounded-xl border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>

            <span className="text-sm text-steam-400">
              Page {data.page} of {totalPages}
            </span>

            <button
              type="button"
              disabled={
                isPending ||
                data.page >= totalPages
              }
              onClick={() =>
                changePage(data.page + 1)
              }
              className="rounded-xl border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Reconciliation details */}

      {selectedReconciliationId && (
        <WarehouseReconciliationDetailsDialog
          key={selectedReconciliationId}
          warehouseId={warehouseId}
          reconciliationId={
            selectedReconciliationId
          }
          onClose={() =>
            setSelectedReconciliationId(null)
          }
        />
      )}
    </section>
  );
}