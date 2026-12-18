"use client";

import { useState } from "react";

import Link from "next/link";

import {
  WAREHOUSES_PATH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import {
  buildWarehouseSearchParams,
} from "@/lib/inventory/warehouses/warehouse.utils";

import type {
  WarehouseFilters as Filters,
  WarehouseListResult,
  WarehouseStatistics,
  ManagedWarehouse,
  WarehouseMenuAction,
  WarehouseOperationType,
} from "@/lib/inventory/warehouses/warehouse.types";

import {
  WarehouseFilters,
} from "./warehouse-filters";

import {
  WarehouseTable,
} from "./warehouse-table";

import {
  WarehouseForm,
} from "./warehouse-form";

import {
  WarehouseOperationForm,
} from "./warehouse-operation-form";

type Props = {
  result: WarehouseListResult;
  filters: Filters;
  regions: string[];
  statistics: WarehouseStatistics;
  showRegionFilter: boolean;
  managerRegion: string | null;
};

export function WarehouseManagement({
  result,
  filters,
  regions,
  statistics,
  showRegionFilter,
  managerRegion,
}: Props) {
  const [formOpen, setFormOpen] =
    useState(false);

  const [
  selectedOperation,
  setSelectedOperation,
] = useState<{
  warehouse: ManagedWarehouse;
  operation: WarehouseOperationType;
} | null>(null);

  const [
    selectedWarehouse,
    setSelectedWarehouse,
  ] = useState<ManagedWarehouse | undefined>(
    undefined,
  );

  const [successMessage, setSuccessMessage] =
    useState<string | null>(null);

  function handleCreate() {
    setSuccessMessage(null);
    setSelectedWarehouse(undefined);
    setFormOpen(true);
  }

  function handleEdit(
    warehouse: ManagedWarehouse,
  ) {
    setSuccessMessage(null);
    setSelectedWarehouse(warehouse);
    setFormOpen(true);
  }

  function handleWarehouseAction(
    warehouse: ManagedWarehouse,
    action: WarehouseMenuAction,
  ) {
    setSuccessMessage(null);

    if (action === "edit") {
      handleEdit(warehouse);
      return;
    }

    setSelectedOperation({
      warehouse,
      operation: action,
    });
  }

  function handleCloseOperation() {
    setSelectedOperation(null);
  }

  function handleOperationSuccess(
    message: string,
  ) {
    handleCloseOperation();
    setSuccessMessage(message);
  }

  function handleCloseForm() {
    setFormOpen(false);
    setSelectedWarehouse(undefined);
  }

  function handleFormSuccess(
    message: string,
  ) {
    handleCloseForm();
    setSuccessMessage(message);
  }

  const canCreateWarehouse =
    showRegionFilter ||
    Boolean(managerRegion?.trim());

  const statisticsCards = [
    {
      label: "Total warehouses",
      value: statistics.total,
      valueClass: "text-espresso-950",
    },
    {
      label: "Active warehouses",
      value: statistics.active,
      valueClass: "text-emerald-700",
    },
    {
      label: "Archived warehouses",
      value: statistics.archived,
      valueClass: "text-steam-400",
    },
  ];

  function getPageHref(page: number) {
    const params =
      buildWarehouseSearchParams({
        ...filters,
        page,
      });

    const query = params.toString();

    return query
      ? `${WAREHOUSES_PATH}?${query}`
      : WAREHOUSES_PATH;
  }

  const firstRecord =
    result.total === 0
      ? 0
      : (result.page - 1) *
          result.pageSize +
        1;

  const lastRecord = Math.min(
    result.page * result.pageSize,
    result.total,
  );

  const paginationClass =
    "rounded-full border border-latte-200 px-4 py-2 text-sm font-medium";

  return (
    <div className="space-y-8">
      {/* Page header */}

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-espresso-950">
            Warehouses
          </h1>

          <p className="mt-2 text-sm text-steam-400">
            Manage warehouse locations,
            inventory configuration and
            operational settings.
          </p>
        </div>

        {canCreateWarehouse && (
          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex items-center gap-2 rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90"
          >
            <span
              aria-hidden="true"
              className="text-lg leading-none"
            >
              +
            </span>

            Add warehouse
          </button>
        )}
      </header>

      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>{successMessage}</span>

          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() =>
              setSuccessMessage(null)
            }
            className="text-lg"
          >
            ×
          </button>
        </div>
      )}

      {/* Statistics */}

      <section
        aria-label="Warehouse statistics"
        className="grid gap-4 sm:grid-cols-3"
      >
        {statisticsCards.map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-latte-200 bg-crema-0 p-5"
          >
            <p className="text-sm font-medium text-steam-400">
              {stat.label}
            </p>

            <p
              className={`mt-3 text-3xl font-semibold tabular-nums ${stat.valueClass}`}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </section>

      {/* Filters and table */}

      <section className="space-y-4">
        <WarehouseFilters
          filters={filters}
          regions={regions}
          showRegionFilter={showRegionFilter}
        />

        <WarehouseTable
          warehouses={result.warehouses}
          isCeo={showRegionFilter}
          onAction={handleWarehouseAction}
        />

        {/* Pagination */}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-steam-400">
            Showing {firstRecord}–{lastRecord}{" "}
            of {result.total} warehouses
          </p>

          {result.totalPages > 1 && (
            <nav
              aria-label="Warehouse pagination"
              className="flex items-center gap-3"
            >
              {result.page > 1 ? (
                <Link
                  href={getPageHref(
                    result.page - 1,
                  )}
                  className={`${paginationClass} text-espresso-950 hover:bg-latte-100`}
                >
                  Previous
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className={`${paginationClass} opacity-40`}
                >
                  Previous
                </span>
              )}

              <span className="text-sm text-steam-400">
                Page {result.page} of{" "}
                {result.totalPages}
              </span>

              {result.page <
              result.totalPages ? (
                <Link
                  href={getPageHref(
                    result.page + 1,
                  )}
                  className={`${paginationClass} text-espresso-950 hover:bg-latte-100`}
                >
                  Next
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className={`${paginationClass} opacity-40`}
                >
                  Next
                </span>
              )}
            </nav>
          )}
        </div>
      </section>
      {formOpen && (
        <WarehouseForm
          key={
            selectedWarehouse?.id ?? "create"
          }
          warehouse={selectedWarehouse}
          regions={regions}
          isCeo={showRegionFilter}
          managerRegion={managerRegion}
          onClose={handleCloseForm}
          onSuccess={handleFormSuccess}
        />
      )}
      {selectedOperation && (
        <WarehouseOperationForm
          key={`${selectedOperation.warehouse.id}-${selectedOperation.operation}`}
          warehouse={selectedOperation.warehouse}
          operation={selectedOperation.operation}
          onClose={handleCloseOperation}
          onSuccess={handleOperationSuccess}
        />
      )}
    </div>
  );
}