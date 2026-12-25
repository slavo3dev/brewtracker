"use client";

import {
  useMemo,
  useState,
  useTransition,
} from "react";

import { useRouter } from "next/navigation";

import {
  WAREHOUSES_PATH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import {
  DEFAULT_WAREHOUSE_HISTORY_FILTERS,
  WAREHOUSE_HISTORY_EVENT_OPTIONS,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.constants";

import {
  buildWarehouseHistorySearchParams,
} from "@/lib/inventory/warehouses/warehouse-details-search-params";

import type {
  WarehouseHistoryEvent,
  WarehouseHistoryFilters,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.types";

import type {
  WarehouseStockProduct,
} from "@/lib/inventory/warehouses/warehouse-stock.types";

import {
  WarehouseHistoryTable,
} from "./warehouse-history-table";

import {
  WarehouseReconciliationDetailsDialog,
} from "./warehouse-reconciliation-details-dialog";

type Props = {
  warehouseId: string;

  products: WarehouseStockProduct[];

  filters: WarehouseHistoryFilters;

  data: {
    warehouse_id: string;
    page: number;
    page_size: number;
    total_count: number;
    items: WarehouseHistoryEvent[];
  };
};

export function WarehouseHistory({
  warehouseId,
  products,
  filters,
  data,
}: Props) {
  const router = useRouter();

  const [isPending, startTransition] =
    useTransition();

  const [
    selectedReconciliationId,
    setSelectedReconciliationId,
  ] = useState<string | null>(null);

  // ==========================================================
  // Derived state
  // ==========================================================

  const productNames = useMemo(
    () =>
      Object.fromEntries(
        products.map((product) => [
          product.product_id,
          product.product_name,
        ]),
      ),
    [products],
  );

  const totalPages = Math.max(
    1,
    Math.ceil(
      data.total_count / data.page_size,
    ),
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
  // Navigation
  // ==========================================================

  function navigate(
    nextFilters: WarehouseHistoryFilters,
  ) {
    if (isPending) {
      return;
    }

    const params =
      buildWarehouseHistorySearchParams(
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

  function updateEventType(
    eventType: WarehouseHistoryFilters["eventType"],
  ) {
    navigate({
      eventType,
      page: 1,
    });
  }

  function clearFilters() {
    navigate({
      ...DEFAULT_WAREHOUSE_HISTORY_FILTERS,
    });
  }

  function changePage(page: number) {
    navigate({
      ...filters,

      page: Math.min(
        Math.max(page, 1),
        totalPages,
      ),
    });
  }

  function refreshHistory() {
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
            Warehouse history
          </h2>

          <p className="mt-1 text-sm text-steam-400">
            Audit trail of warehouse configuration,
            product assignments and inventory
            operations.
          </p>
        </div>

        <button
          type="button"
          disabled={isPending}
          onClick={refreshHistory}
          className="rounded-full border border-latte-200 bg-white px-4 py-2.5 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending
            ? "Loading..."
            : "Refresh history"}
        </button>
      </header>

      {/* Audit information */}

      <div className="rounded-xl border border-latte-200 bg-latte-50 p-4 text-sm leading-6 text-steam-400">
        Warehouse history contains permanent audit
        records. Recorded events cannot be edited
        or deleted.
      </div>

      {/* Filters */}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56">
          <label
            htmlFor="warehouse-history-event"
            className="mb-1.5 block text-xs font-medium text-steam-400"
          >
            Event type
          </label>

          <select
            id="warehouse-history-event"
            value={filters.eventType}
            disabled={isPending}
            onChange={(event) =>
              updateEventType(
                event.target
                  .value as WarehouseHistoryFilters["eventType"],
              )
            }
            className="w-full rounded-xl border border-latte-200 bg-white px-4 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500"
          >
            {WAREHOUSE_HISTORY_EVENT_OPTIONS.map(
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

        {filters.eventType !== "all" && (
          <button
            type="button"
            disabled={isPending}
            onClick={clearFilters}
            className="rounded-xl border border-latte-200 px-4 py-2.5 text-sm font-medium text-steam-400 transition hover:bg-latte-50 disabled:opacity-50"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* History information */}

      <p className="text-xs leading-5 text-steam-400">
        Events are ordered from newest to oldest.
        All dates and times are displayed in UTC.
        Expand an event to inspect its original
        audit values.
      </p>

      {/* History table */}

      <WarehouseHistoryTable
        events={data.items}
        productNames={productNames}
        onViewReconciliation={
          setSelectedReconciliationId
        }
      />

      {/* Pagination */}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-steam-400">
          {data.items.length === 0
            ? `Showing 0 events of ${data.total_count}`
            : `Showing ${firstVisibleItem}–${lastVisibleItem} of ${data.total_count} events`}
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