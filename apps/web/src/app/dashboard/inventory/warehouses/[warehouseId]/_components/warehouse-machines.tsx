"use client";

import {
  useMemo,
  useState,
  useTransition,
} from "react";

import { useRouter } from "next/navigation";

import {
  MACHINE_PAGE_SIZE,
  MACHINE_STATUSES,
  MACHINE_STATUS_LABELS,
} from "@/lib/inventory/machines/machine.constants";

import type {
  Machine,
  MachineStatus,
} from "@/lib/inventory/machines/machine.types";

import {
  WarehouseMachinesTable,
} from "./warehouse-machines-table";

type Props = {
  machines: Machine[];
};

type StatusFilter = MachineStatus | "all";

export function WarehouseMachines({
  machines,
}: Props) {
  const router = useRouter();

  const [search, setSearch] =
    useState("");

  const [status, setStatus] =
    useState<StatusFilter>("all");

  const [page, setPage] =
    useState(1);

  const [isRefreshing, startTransition] =
    useTransition();

  // ==========================================================
  // Statistics
  // ==========================================================

  const statistics = useMemo(
    () => ({
      total: machines.length,

      active: machines.filter(
        (machine) =>
          machine.status === "active",
      ).length,

      stored: machines.filter(
        (machine) =>
          machine.status === "stored",
      ).length,

      maintenance: machines.filter(
        (machine) =>
          machine.status === "maintenance",
      ).length,

      inactive: machines.filter(
        (machine) =>
          machine.status === "inactive",
      ).length,

      archived: machines.filter(
        (machine) =>
          machine.status === "retired",
      ).length,
    }),
    [machines],
  );

  const statisticCards = [
    {
      label: "Total machines",
      value: statistics.total,
      className: "text-espresso-950",
    },
    {
      label: "Active",
      value: statistics.active,
      className: "text-emerald-700",
    },
    {
      label: "Stored",
      value: statistics.stored,
      className: "text-blue-700",
    },
    {
      label: "Maintenance",
      value: statistics.maintenance,
      className: "text-amber-700",
    },
    {
      label: "Inactive",
      value: statistics.inactive,
      className: "text-steam-400",
    },
    {
      label: "Archived",
      value: statistics.archived,
      className: "text-red-700",
    },
  ];

  // ==========================================================
  // Search and filtering
  // ==========================================================

  const filteredMachines = useMemo(() => {
    const normalizedSearch =
      search.trim().toLowerCase();

    return machines.filter((machine) => {
      const matchesStatus =
        status === "all" ||
        machine.status === status;

      if (!matchesStatus) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      const searchableValues = [
        machine.name,
        machine.model,
        machine.serial_number,
        machine.qr_code,
      ];

      return searchableValues.some(
        (value) =>
          value
            ?.toLowerCase()
            .includes(normalizedSearch),
      );
    });
  }, [
    machines,
    search,
    status,
  ]);

  // ==========================================================
  // Pagination
  // ==========================================================

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredMachines.length /
        MACHINE_PAGE_SIZE,
    ),
  );

  const currentPage = Math.min(
    page,
    totalPages,
  );

  const firstIndex =
    (currentPage - 1) *
    MACHINE_PAGE_SIZE;

  const visibleMachines =
    filteredMachines.slice(
      firstIndex,
      firstIndex + MACHINE_PAGE_SIZE,
    );

  const firstVisibleItem =
    visibleMachines.length > 0
      ? firstIndex + 1
      : 0;

  const lastVisibleItem =
    firstIndex + visibleMachines.length;

  // ==========================================================
  // Handlers
  // ==========================================================

  function updateSearch(value: string) {
    setSearch(value);
    setPage(1);
  }

  function updateStatus(
    value: StatusFilter,
  ) {
    setStatus(value);
    setPage(1);
  }

  function clearFilters() {
    setSearch("");
    setStatus("all");
    setPage(1);
  }

  function refreshMachines() {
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
      aria-busy={isRefreshing}
    >
      {/* Header */}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-espresso-950">
            Warehouse machines
          </h2>

          <p className="mt-1 text-sm text-steam-400">
            Coffee machines currently assigned
            to this warehouse.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshMachines}
          disabled={isRefreshing}
          className="rounded-full border border-latte-200 bg-white px-4 py-2.5 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isRefreshing
            ? "Refreshing..."
            : "Refresh machines"}
        </button>
      </header>

      {/* Statistics */}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {statisticCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-latte-200 bg-white p-4"
          >
            <p className="text-xs font-medium text-steam-400">
              {card.label}
            </p>

            <p
              className={`mt-2 text-2xl font-semibold ${card.className}`}
            >
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Management information */}

      <div className="rounded-xl border border-latte-200 bg-latte-50 p-4 text-sm leading-6 text-steam-400">
        This section displays the current machine
        assignments for this warehouse. Open a
        machine&apos;s details page to manage its
        location, status or configuration.
      </div>

      {/* Filters */}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <label
            htmlFor="warehouse-machine-search"
            className="mb-1.5 block text-xs font-medium text-steam-400"
          >
            Search machines
          </label>

          <input
            id="warehouse-machine-search"
            type="search"
            value={search}
            onChange={(event) =>
              updateSearch(
                event.target.value,
              )
            }
            placeholder="Name, model, serial or QR code"
            className="w-full rounded-xl border border-latte-200 bg-white px-4 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500"
          />
        </div>

        <div className="min-w-48">
          <label
            htmlFor="warehouse-machine-status"
            className="mb-1.5 block text-xs font-medium text-steam-400"
          >
            Machine status
          </label>

          <select
            id="warehouse-machine-status"
            value={status}
            onChange={(event) =>
              updateStatus(
                event.target.value as StatusFilter,
              )
            }
            className="w-full rounded-xl border border-latte-200 bg-white px-4 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500"
          >
            <option value="all">
              All statuses
            </option>

            {MACHINE_STATUSES.map(
              (machineStatus) => (
                <option
                  key={machineStatus}
                  value={machineStatus}
                >
                  {
                    MACHINE_STATUS_LABELS[
                      machineStatus
                    ]
                  }
                </option>
              ),
            )}
          </select>
        </div>

        {(search !== "" ||
          status !== "all") && (
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-xl border border-latte-200 px-4 py-2.5 text-sm font-medium text-steam-400 transition hover:bg-latte-50"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Machine table */}

      {machines.length === 0 ? (
        <div className="rounded-2xl border border-latte-200 bg-white px-6 py-12 text-center">
          <h3 className="font-medium text-espresso-950">
            No machines assigned
          </h3>

          <p className="mt-2 text-sm text-steam-400">
            There are currently no machines
            assigned to this warehouse.
          </p>
        </div>
      ) : (
        <WarehouseMachinesTable
          machines={visibleMachines}
        />
      )}

      {/* Pagination */}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-steam-400">
          {visibleMachines.length === 0
            ? "Showing 0 machines"
            : `Showing ${firstVisibleItem}–${lastVisibleItem} of ${filteredMachines.length} machines`}
        </p>

        {totalPages > 1 && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={
                currentPage <= 1 ||
                isRefreshing
              }
              onClick={() =>
                setPage(currentPage - 1)
              }
              className="rounded-xl border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>

            <span className="text-sm text-steam-400">
              Page {currentPage} of {totalPages}
            </span>

            <button
              type="button"
              disabled={
                currentPage >= totalPages ||
                isRefreshing
              }
              onClick={() =>
                setPage(currentPage + 1)
              }
              className="rounded-xl border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </section>
  );
}