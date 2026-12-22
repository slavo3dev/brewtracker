"use client";

import {
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";

import { useRouter } from "next/navigation";

import {
  DEFAULT_WAREHOUSE_STOCK_FILTERS,
  WAREHOUSE_STOCK_ASSIGNMENT_OPTIONS,
  WAREHOUSE_STOCK_PAGE_SIZE,
  WAREHOUSE_STOCK_STATUS_OPTIONS,
} from "@/lib/inventory/warehouses/warehouse-stock.constants";

import type {
  WarehouseStockAssignmentFilter,
  WarehouseStockFilters,
  WarehouseStockOverview,
  WarehouseStockProduct,
  WarehouseStockStatistics as Statistics,
  WarehouseStockStatusFilter,
} from "@/lib/inventory/warehouses/warehouse-stock.types";

import { WarehouseStockStatistics } from "./warehouse-stock-statistics";

import { WarehouseStockTable } from "./warehouse-stock-table";

import { WarehouseStockInitializationDialog } from "./warehouse-stock-initialization-dialog";

import { WarehouseSupplierReceiptDialog } from "./warehouse-supplier-receipt-dialog";

import {
  loadPendingWarehouseReceipt,
} from "@/lib/inventory/warehouses/warehouse-receipt-recovery";

type Props = {
  data: WarehouseStockOverview;
  userId: string;
};

// ============================================================
// Product eligibility
// ============================================================

function isActiveProduct(product: WarehouseStockProduct): boolean {
  return (
    product.assignment_id !== null &&
    product.assignment_is_active &&
    product.product_is_active
  );
}

// ============================================================
// Stock statistics
// ============================================================

function calculateStockStatistics(data: WarehouseStockOverview): Statistics {
  const activeProducts = data.products.filter(isActiveProduct);

  const inactiveProducts = data.products.filter(
    (product) => product.assignment_id !== null && !isActiveProduct(product),
  );

  const unassignedProducts = data.products.filter(
    (product) => product.assignment_id === null,
  );

  return {
    trackedProducts: data.products.length,

    activeProducts: activeProducts.length,

    inactiveProducts: inactiveProducts.length,

    unassignedProducts: unassignedProducts.length,

    inStock: data.is_initialized
      ? activeProducts.filter((product) => product.stock_status === "in_stock")
          .length
      : null,

    lowStock: data.is_initialized
      ? activeProducts.filter((product) => product.stock_status === "low_stock")
          .length
      : null,

    outOfStock: data.is_initialized
      ? activeProducts.filter(
          (product) => product.stock_status === "out_of_stock",
        ).length
      : null,
  };
}

// ============================================================
// Product filtering
// ============================================================

function matchesAssignmentFilter(
  product: WarehouseStockProduct,
  assignment: WarehouseStockAssignmentFilter,
): boolean {
  switch (assignment) {
    case "active":
      return isActiveProduct(product);

    case "inactive":
      return product.assignment_id !== null && !isActiveProduct(product);

    case "unassigned":
      return product.assignment_id === null;

    default:
      return true;
  }
}

function filterStockProducts(
  products: WarehouseStockProduct[],
  filters: WarehouseStockFilters,
): WarehouseStockProduct[] {
  const search = filters.search.trim().toLowerCase();

  return products.filter((product) => {
    const matchesSearch =
      !search ||
      product.product_name.toLowerCase().includes(search) ||
      product.sku.toLowerCase().includes(search) ||
      (product.category ?? "").toLowerCase().includes(search);

    const matchesStatus =
      filters.status === "all" || product.stock_status === filters.status;

    const matchesAssignment = matchesAssignmentFilter(
      product,
      filters.assignment,
    );

    return matchesSearch && matchesStatus && matchesAssignment;
  });
}

// ============================================================
// Date formatting
// ============================================================

function formatInitializationDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

// ============================================================
// Main warehouse stock component
// ============================================================

export function WarehouseStock({ data, userId, }: Props) {
  const router = useRouter();

  const [isRefreshing, startRefresh] = useTransition();

  const [filters, setFilters] = useState<WarehouseStockFilters>(
    DEFAULT_WAREHOUSE_STOCK_FILTERS,
  );

  const [isInitializationOpen, setIsInitializationOpen] = useState(false);

  const [isSupplierReceiptOpen, setIsSupplierReceiptOpen] = useState(false);

  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [
    hasPendingReceipt,
    setHasPendingReceipt,
  ] = useState(false);

  const [
    isReceiptRecoveryReady,
    setIsReceiptRecoveryReady,
  ] = useState(false);

  const [
    receiptRecoveryError,
    setReceiptRecoveryError,
  ] = useState<string | null>(null);

  useEffect(() => {
    function checkPendingReceipt() {
      try {
        const pending =
          loadPendingWarehouseReceipt(
            userId,
            data.warehouse_id,
          );

        setHasPendingReceipt(pending !== null);
        setReceiptRecoveryError(null);
      } catch (error) {
        setReceiptRecoveryError(
          error instanceof Error
            ? error.message
            : "Unable to access pending supplier receipts.",
        );
      } finally {
        setIsReceiptRecoveryReady(true);
      }
    }

    checkPendingReceipt();

    window.addEventListener(
      "storage",
      checkPendingReceipt,
    );

    return () => {
      window.removeEventListener(
        "storage",
        checkPendingReceipt,
      );
    };
  }, [userId, data.warehouse_id]);
  
  const isArchived = data.warehouse_status === "archived";

  const canInitialize =
    !isArchived && !data.is_initialized && data.products.length > 0;

  const canRecordSupplierReceipt =
    isReceiptRecoveryReady &&
    !receiptRecoveryError &&
    (
      hasPendingReceipt ||
      (
        !isArchived &&
        data.is_initialized &&
        data.products.some(isActiveProduct)
      )
    );

  const statistics = useMemo(() => calculateStockStatistics(data), [data]);

  const filteredProducts = useMemo(
    () => filterStockProducts(data.products, filters),
    [data.products, filters],
  );

  const totalProducts = filteredProducts.length;

  const totalPages = Math.max(
    1,
    Math.ceil(totalProducts / WAREHOUSE_STOCK_PAGE_SIZE),
  );

  const currentPage = Math.min(Math.max(filters.page, 1), totalPages);

  const pageStart = (currentPage - 1) * WAREHOUSE_STOCK_PAGE_SIZE;

  const visibleProducts = filteredProducts.slice(
    pageStart,
    pageStart + WAREHOUSE_STOCK_PAGE_SIZE,
  );

  const hasFilters =
    filters.search !== "" ||
    filters.status !== "all" ||
    filters.assignment !== "all";

  // ==========================================================
  // Filter handlers
  // ==========================================================

  function updateSearch(search: string) {
    setFilters((current) => ({
      ...current,
      search,
      page: 1,
    }));
  }

  function updateStatus(status: WarehouseStockStatusFilter) {
    setFilters((current) => ({
      ...current,
      status,
      page: 1,
    }));
  }

  function updateAssignment(assignment: WarehouseStockAssignmentFilter) {
    setFilters((current) => ({
      ...current,
      assignment,
      page: 1,
    }));
  }

  function changePage(page: number) {
    setFilters((current) => ({
      ...current,
      page: Math.min(Math.max(page, 1), totalPages),
    }));
  }

  function resetFilters() {
    setFilters(DEFAULT_WAREHOUSE_STOCK_FILTERS);
  }

  function refreshStock() {
    startRefresh(() => {
      router.refresh();
    });
  }

  return (
    <section className="space-y-6">
      {/* Section header */}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-espresso-950">
            Warehouse stock
          </h2>

          <p className="mt-1 text-sm text-steam-400">
            Monitor inventory balances, stock availability and replenishment
            requirements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={refreshStock}
            disabled={isRefreshing}
            className="rounded-full border border-latte-200 bg-white px-4 py-2.5 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRefreshing ? "Refreshing..." : "Refresh stock"}
          </button>

          {canInitialize && (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => {
                setSuccessMessage(null);
                setIsInitializationOpen(true);
              }}
              className="rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Initialize warehouse stock
            </button>
          )}
          {canRecordSupplierReceipt && (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => {
                setSuccessMessage(null);
                setIsSupplierReceiptOpen(true);
              }}
              className="rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {hasPendingReceipt
                ? "Recover pending receipt"
                : "Record supplier receipt"}
            </button>
          )}
        </div>
      </header>

      {receiptRecoveryError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {receiptRecoveryError}
        </div>
      )}

      {hasPendingReceipt && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4"
        >
          <p className="font-medium text-amber-900">
            Unresolved supplier receipt
          </p>

          <p className="mt-1 text-sm text-amber-800">
            A previous supplier receipt has not been
            confirmed. Recover the original submission
            before recording another delivery.
          </p>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"
        >
          {successMessage}
        </div>
      )}

      {/* Initialization notice */}

      {!data.is_initialized && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h3 className="font-semibold text-amber-900">
            Warehouse stock is not initialized
          </h3>

          <p className="mt-2 text-sm leading-6 text-amber-800">
            Opening stock must be confirmed through a physical inventory count
            before warehouse balances can be treated as reliable on-hand
            quantities.
          </p>

          {data.products.length === 0 && !isArchived && (
            <p className="mt-2 text-sm font-medium text-amber-900">
              Assign products in the Products tab before initializing warehouse
              stock.
            </p>
          )}

          {!isArchived && data.products.length > 0 && (
            <p className="mt-2 text-sm text-amber-800">
              All accountable products must be counted, including products with
              zero physical stock.
            </p>
          )}

          {isArchived && (
            <p className="mt-2 text-sm text-amber-800">
              Restore this warehouse before initializing its stock.
            </p>
          )}
        </div>
      )}

      {/* Confirmed initialization */}

      {data.is_initialized && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-emerald-800">
              Warehouse stock initialized
            </p>

            {data.initialized_at && (
              <p className="text-xs text-emerald-700">
                Confirmed: {formatInitializationDate(data.initialized_at)} UTC
              </p>
            )}
          </div>
        </div>
      )}

      {/* Archived warehouse notice */}

      {isArchived && (
        <div className="rounded-xl border border-latte-200 bg-latte-50 p-4 text-sm text-steam-400">
          This warehouse is archived. Stock information is read-only.
        </div>
      )}

      {/* Stock statistics */}

      <WarehouseStockStatistics statistics={statistics} />

      {/* Historical product notice */}

      {statistics.unassignedProducts > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {statistics.unassignedProducts} historically tracked{" "}
          {statistics.unassignedProducts === 1 ? "product is" : "products are"}{" "}
          not currently assigned to this warehouse. These products remain
          visible for inventory accountability.
        </div>
      )}

      {/* Empty warehouse */}

      {data.products.length === 0 ? (
        <div className="rounded-2xl border border-latte-200 bg-white px-6 py-12 text-center">
          <h3 className="font-medium text-espresso-950">
            No warehouse stock products
          </h3>

          <p className="mt-2 text-sm text-steam-400">
            {isArchived
              ? "This warehouse has no tracked stock products."
              : "Assign products to this warehouse using the Products tab."}
          </p>
        </div>
      ) : (
        <>
          {/* Search and filters */}

          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label
                htmlFor="warehouse-stock-search"
                className="mb-1.5 block text-xs font-medium text-steam-400"
              >
                Search products
              </label>

              <input
                id="warehouse-stock-search"
                type="search"
                value={filters.search}
                onChange={(event) => updateSearch(event.target.value)}
                placeholder="Product name, SKU or category"
                className="w-full rounded-xl border border-latte-200 bg-white px-4 py-2.5 text-sm text-espresso-950 outline-none transition focus:border-copper-500"
              />
            </div>

            <div>
              <label
                htmlFor="warehouse-stock-status"
                className="mb-1.5 block text-xs font-medium text-steam-400"
              >
                Stock status
              </label>

              <select
                id="warehouse-stock-status"
                value={filters.status}
                onChange={(event) =>
                  updateStatus(event.target.value as WarehouseStockStatusFilter)
                }
                className="rounded-xl border border-latte-200 bg-white px-4 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500"
              >
                {WAREHOUSE_STOCK_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="warehouse-stock-assignment"
                className="mb-1.5 block text-xs font-medium text-steam-400"
              >
                Assignment
              </label>

              <select
                id="warehouse-stock-assignment"
                value={filters.assignment}
                onChange={(event) =>
                  updateAssignment(
                    event.target.value as WarehouseStockAssignmentFilter,
                  )
                }
                className="rounded-xl border border-latte-200 bg-white px-4 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500"
              >
                {WAREHOUSE_STOCK_ASSIGNMENT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-xl border border-latte-200 px-4 py-2.5 text-sm font-medium text-steam-400 transition hover:bg-latte-50"
              >
                Clear filters
              </button>
            )}
          </div>

          {/* Quantity information */}

          <p className="text-xs text-steam-400">
            All stock quantities are displayed in product base units. Suggested
            replenishment is calculated against the configured target stock
            level.
          </p>

          {/* Stock table */}

          <WarehouseStockTable
            products={visibleProducts}
            isInitialized={data.is_initialized}
          />

          {/* Pagination */}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-steam-400">
              {totalProducts === 0
                ? "Showing 0 products"
                : `Showing ${pageStart + 1}–${Math.min(
                    pageStart + WAREHOUSE_STOCK_PAGE_SIZE,
                    totalProducts,
                  )} of ${totalProducts} products`}
            </p>

            {totalPages > 1 && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => changePage(currentPage - 1)}
                  className="rounded-xl border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <span className="text-sm text-steam-400">
                  Page {currentPage} of {totalPages}
                </span>

                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => changePage(currentPage + 1)}
                  className="rounded-xl border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </>
      )}
      {isInitializationOpen && (
        <WarehouseStockInitializationDialog
          warehouseId={data.warehouse_id}
          onClose={() => {
            setIsInitializationOpen(false);
            refreshStock();
          }}
          onSuccess={() => {
            setIsInitializationOpen(false);

            setSuccessMessage(
              "Warehouse opening stock was successfully initialized.",
            );

            refreshStock();
          }}
        />
      )}
      {isSupplierReceiptOpen && (
        <WarehouseSupplierReceiptDialog
          data={data}
          userId={userId}
          onClose={() => {
            setIsSupplierReceiptOpen(false);

            try {
              setHasPendingReceipt(
                loadPendingWarehouseReceipt(
                  userId,
                  data.warehouse_id,
                ) !== null,
              );
            } catch (error) {
              setReceiptRecoveryError(
                error instanceof Error
                  ? error.message
                  : "Unable to check pending receipt.",
              );
            }

            refreshStock();
          }}
          onSuccess={() => {
            setIsSupplierReceiptOpen(false);
            setHasPendingReceipt(false);

            setSuccessMessage(
              "Supplier receipt recorded successfully.",
            );

            refreshStock();
          }}
        />
      )}
    </section>
  );
}
