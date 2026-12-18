"use client";

import { useState } from "react";

import type {
  WarehouseDetails,
} from "@/lib/inventory/warehouses/warehouse.types";

import type {
  WarehouseProductsData,
  AssignedWarehouseProduct,
  WarehouseProductMenuAction,
  WarehouseProductOperationType,
} from "@/lib/inventory/warehouses/warehouse-product.types";

import {
  WarehouseProductForm,
} from "./warehouse-product-form";

import {
  WarehouseProductBulkForm,
} from "./warehouse-product-bulk-form";

import {
  WarehouseProductOperationForm,
} from "./warehouse-product-operation-form";

import {
  WarehouseProductActionsMenu,
} from "./warehouse-product-actions-menu";

type Props = {
  warehouse: WarehouseDetails;
  data: WarehouseProductsData;
};

type ProductStatusFilter =
  | "all"
  | "active"
  | "inactive";

const PAGE_SIZE = 20;

const headerClass =
  "whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-steam-400";

const cellClass =
  "px-4 py-4 text-sm text-espresso-950";

export function WarehouseProducts({
  warehouse,
  data,
}: Props) {
  const {
    assignments,
    availableProducts,
  } = data;

  const [search, setSearch] = useState("");

  const [status, setStatus] =
    useState<ProductStatusFilter>("all");

  const [page, setPage] = useState(1);

  type ProductDialog =
    | { type: "assign" }
    | { type: "bulk" }
    | {
        type: "edit";
        assignment: AssignedWarehouseProduct;
      }
    | {
        type: "operation";
        assignment: AssignedWarehouseProduct;
        operation: WarehouseProductOperationType;
      };

  const [dialog, setDialog] =
    useState<ProductDialog | null>(null);

  const [successMessage, setSuccessMessage] =
    useState<string | null>(null);

  const isArchived =
    warehouse.status === "archived";

  const normalizedSearch =
    search.trim().toLowerCase();

  const filteredAssignments =
    assignments.filter((assignment) => {
      const matchesSearch =
        assignment.product.name
          .toLowerCase()
          .includes(normalizedSearch) ||
        (assignment.product.sku ?? "")
          .toLowerCase()
          .includes(normalizedSearch);

      const matchesStatus =
        status === "all" ||
        (
          status === "active" &&
          assignment.is_active
        ) ||
        (
          status === "inactive" &&
          !assignment.is_active
        );

      return matchesSearch && matchesStatus;
    });

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredAssignments.length / PAGE_SIZE,
    ),
  );

  const currentPage = Math.min(
    page,
    totalPages,
  );

  const offset =
    (currentPage - 1) * PAGE_SIZE;

  const visibleAssignments =
    filteredAssignments.slice(
      offset,
      offset + PAGE_SIZE,
    );

  function handleSuccess(message: string) {
    setDialog(null);
    setSuccessMessage(message);
  }

  function handleProductAction(
    assignment: AssignedWarehouseProduct,
    action: WarehouseProductMenuAction,
  ) {
    setSuccessMessage(null);

    if (action === "edit") {
      setDialog({
        type: "edit",
        assignment,
      });

      return;
    }

    setDialog({
      type: "operation",
      assignment,
      operation: action,
    });
  }

  return (
    <div className="space-y-6">
      {/* Section header */}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-espresso-950">
            Warehouse products
          </h2>

          <p className="mt-1 text-sm text-steam-400">
            Configure products and warehouse-specific
            stock requirements.
          </p>
        </div>

        {!isArchived && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={
                availableProducts.length === 0
              }
              onClick={() => {
                setSuccessMessage(null);

                setDialog({
                  type: "bulk",
                });
              }}
              className="rounded-full border border-latte-200 px-5 py-2.5 text-sm font-medium text-espresso-950 transition hover:bg-latte-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Bulk assign
            </button>

            <button
              type="button"
              disabled={
                availableProducts.length === 0
              }
              onClick={() => {
                setSuccessMessage(null);

                setDialog({
                  type: "assign",
                });
              }}
              className="rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              + Assign product
            </button>
          </div>
        )}
      </header>

      {/* Success feedback */}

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

      {/* Archived notice */}

      {isArchived && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Product configuration is read-only
          while the warehouse is archived.
        </p>
      )}

      {/* Catalog availability */}

      {!isArchived &&
        availableProducts.length === 0 && (
          <p className="rounded-xl border border-latte-200 bg-latte-100 p-3 text-sm text-steam-400">
            No additional active catalog
            products are available for assignment.
          </p>
        )}

      {/* Statistics */}

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          {
            label: "Assigned products",
            value: assignments.length,
          },
          {
            label: "Active assignments",
            value: assignments.filter(
              (assignment) =>
                assignment.is_active,
            ).length,
          },
          {
            label: "Inactive assignments",
            value: assignments.filter(
              (assignment) =>
                !assignment.is_active,
            ).length,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-latte-200 bg-crema-0 p-5"
          >
            <p className="text-sm text-steam-400">
              {stat.label}
            </p>

            <p className="mt-2 text-2xl font-semibold tabular-nums text-espresso-950">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filters */}

      <div className="flex flex-wrap gap-3">
        <input
          aria-label="Search assigned products"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Search product name or SKU..."
          className="min-w-56 flex-1 rounded-xl border border-latte-200 bg-crema-0 px-3 py-2.5 text-sm"
        />

        <select
          aria-label="Assignment status"
          value={status}
          onChange={(event) => {
            setStatus(
              event.target
                .value as ProductStatusFilter,
            );

            setPage(1);
          }}
          className="rounded-xl border border-latte-200 bg-crema-0 px-3 py-2.5 text-sm"
        >
          <option value="all">
            All statuses
          </option>

          <option value="active">
            Active
          </option>

          <option value="inactive">
            Inactive
          </option>
        </select>

        <button
          type="button"
          onClick={() => {
            setSearch("");
            setStatus("all");
            setPage(1);
          }}
          className="rounded-full border border-latte-200 px-5 py-2.5 text-sm"
        >
          Reset
        </button>
      </div>

      {/* Products table */}

      {visibleAssignments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-latte-200 px-6 py-12 text-center">
          <h3 className="font-medium text-espresso-950">
            {assignments.length === 0
              ? "No products assigned"
              : "No matching products"}
          </h3>

          <p className="mt-2 text-sm text-steam-400">
            {assignments.length === 0
              ? isArchived
                ? "This warehouse has no product assignments."
                : "Assign products from the inventory catalog to configure this warehouse."
              : "Try changing your search or filters."}
          </p>
        </div>
      ) : (
       <div className="overflow-x-auto rounded-2xl border border-latte-200 bg-crema-0 has-[[aria-expanded=true]]:pb-36">
          <table className="w-full border-collapse">
            <thead className="border-b border-latte-200 bg-latte-100">
              <tr>
                {[
                  "Product",
                  "SKU",
                  "Packaging",
                  "Base unit",
                  "Minimum stock",
                  "Target stock",
                  "Order",
                  "Status",
                  ...(!isArchived ? ["Actions"] : []),
                ].map((heading) => (
                  <th
                    key={heading}
                    scope="col"
                    className={headerClass}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-latte-200">
              {visibleAssignments.map(
                (assignment) => (
                  <tr
                    key={assignment.id}
                    className="transition-colors hover:bg-latte-100/40"
                  >
                    <td className={cellClass}>
                      <div className="min-w-40">
                        <p className="font-medium">
                          {
                            assignment.product
                              .name
                          }
                        </p>

                        {!assignment.product
                          .is_active && (
                          <p className="mt-1 text-xs text-amber-700">
                            Catalog product inactive
                          </p>
                        )}
                      </div>
                    </td>

                    <td className={cellClass}>
                      {assignment.product.sku ??
                        "—"}
                    </td>

                    <td className={cellClass}>
                      <div className="min-w-32">
                        {assignment.product
                          .package_description ||
                          `1 ${assignment.product.issue_unit} = ${assignment.product.units_per_issue_unit} ${assignment.product.base_unit}`}
                      </div>
                    </td>

                    <td className={cellClass}>
                      {
                        assignment.product
                          .base_unit
                      }
                    </td>

                    <td className={cellClass}>
                      <span className="tabular-nums">
                        {
                          assignment
                            .minimum_stock_level
                        }
                      </span>
                    </td>

                    <td className={cellClass}>
                      <span className="tabular-nums">
                        {assignment.par_level}
                      </span>
                    </td>

                    <td className={cellClass}>
                      {assignment.display_order}
                    </td>

                    <td className={cellClass}>
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${
                          assignment.is_active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-latte-100 text-steam-400"
                        }`}
                      >
                        {assignment.is_active
                          ? "Active"
                          : "Inactive"}
                      </span>
                    </td>

                    {!isArchived && (
                    <td className={`${cellClass} text-right`}>
                      <WarehouseProductActionsMenu
                        assignment={assignment}
                        onAction={(action) =>
                          handleProductAction(
                            assignment,
                            action,
                          )
                        }
                      />
                    </td>
                  )}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-steam-400">
          Showing{" "}
          {filteredAssignments.length === 0
            ? 0
            : offset + 1}
          –
          {Math.min(
            offset + PAGE_SIZE,
            filteredAssignments.length,
          )}{" "}
          of {filteredAssignments.length} products
        </p>

        {totalPages > 1 && (
          <nav
            aria-label="Warehouse product pagination"
            className="flex items-center gap-3"
          >
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() =>
                setPage(currentPage - 1)
              }
              className="rounded-full border border-latte-200 px-4 py-2 text-sm disabled:opacity-40"
            >
              Previous
            </button>

            <span className="text-sm text-steam-400">
              Page {currentPage} of {totalPages}
            </span>

            <button
              type="button"
              disabled={
                currentPage >= totalPages
              }
              onClick={() =>
                setPage(currentPage + 1)
              }
              className="rounded-full border border-latte-200 px-4 py-2 text-sm disabled:opacity-40"
            >
              Next
            </button>
          </nav>
        )}
      </div>

      {/* Assignment dialog */}

      {!isArchived && dialog?.type === "assign" && (
        <WarehouseProductForm
          key="assign"
          warehouseId={warehouse.id}
          availableProducts={availableProducts}
          onClose={() => setDialog(null)}
          onSuccess={handleSuccess}
        />
      )}

      {!isArchived && dialog?.type === "edit" && (
        <WarehouseProductForm
          key={`edit-${dialog.assignment.id}`}
          warehouseId={warehouse.id}
          availableProducts={availableProducts}
          assignment={dialog.assignment}
          onClose={() => setDialog(null)}
          onSuccess={handleSuccess}
        />
      )}

      {!isArchived && dialog?.type === "bulk" && (
        <WarehouseProductBulkForm
          warehouseId={warehouse.id}
          availableProducts={availableProducts}
          onClose={() => setDialog(null)}
          onSuccess={handleSuccess}
        />
      )}

      {!isArchived && dialog?.type === "operation" && (
        <WarehouseProductOperationForm
          key={`${dialog.assignment.id}-${dialog.operation}`}
          warehouseId={warehouse.id}
          assignment={dialog.assignment}
          operation={dialog.operation}
          onClose={() => setDialog(null)}
          onSuccess={handleSuccess}
        />
      )}
    </div>
  );
}