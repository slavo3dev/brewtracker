"use client";

import { useMemo, useState } from "react";

import type {
  WarehouseTransferData,
  WarehouseTransferProduct,
  WarehouseTransferType,
} from "@/lib/inventory/inventory-service";

import { recordWarehouseTransferAction } from "./actions";

import { useWarehouseTransferStock } from "./use-warehouse-transfer-stock";
import { useDriverTransferStock } from "./use-driver-transfer-stock";
import { DriverInventoryStockCard } from "./driver-inventory-stock-card";
import type { DriverTransferStockProduct } from "@/lib/inventory/drivers/driver-transfer-stock.types";
import { getProjectedDriverQuantity } from "@/lib/inventory/drivers/driver-transfer-stock.utils";

import {
  getWarehouseAvailableQuantity,
  exceedsWarehouseAvailableStock,
} from "@/lib/inventory/warehouses/warehouse-transfer-stock.utils";

import { parseWarehouseStockQuantity } from "@/lib/inventory/warehouses/warehouse-product.validation";

import { calculateWarehouseReceiptQuantity } from "@/lib/inventory/warehouses/warehouse-stock.validation";

import type { WarehouseStockOverview } from "@/lib/inventory/warehouses/warehouse-stock.types";

type Props = WarehouseTransferData;

type TransferItemState = {
  id: string;
  productId: string;
  issueQuantity: string;
  looseQuantity: string;
};

const inputClass =
  "w-full rounded-xl border border-latte-200 bg-crema-0 px-4 py-2.5 text-sm text-espresso-950 outline-none transition focus:border-copper-500 focus:ring-2 focus:ring-copper-500/20";

function createTransferItem(): TransferItemState {
  return {
    id: crypto.randomUUID(),
    productId: "",
    issueQuantity: "0",
    looseQuantity: "0",
  };
}

export function WarehouseTransferForm({
  warehouses,
  drivers,
  products,
}: Props) {
  const [movementType, setMovementType] =
    useState<WarehouseTransferType>("warehouse_issue");

  const [warehouseId, setWarehouseId] = useState("");

  const {
    data: warehouseStock,
    error: stockError,
    isLoading: isStockLoading,
    refresh: refreshWarehouseStock,
  } = useWarehouseTransferStock(warehouseId);

  const [driverId, setDriverId] = useState("");

  const {
    data: driverStock,
    error: driverStockError,
    isLoading: isDriverStockLoading,
    refresh: refreshDriverStock,
  } = useDriverTransferStock(driverId);

  const driverStockByProductId = useMemo(
    () => new Map(driverStock?.products.map((product) => [product.productId, product])),
    [driverStock],
  );

  const driverName =
    drivers.find((driver) => driver.id === driverId)?.full_name ?? null;

  const driverStockAvailable =
    driverStock !== null && !driverStockError && !isDriverStockLoading;

  const [items, setItems] = useState<TransferItemState[]>(() => [
    createTransferItem(),
  ]);

  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [success, setSuccess] = useState<string | null>(null);

  const isWarehouseIssue = movementType === "warehouse_issue";

  const isStockUnavailable =
    Boolean(warehouseId) &&
    (isStockLoading || Boolean(stockError) || warehouseStock === null);

  const isWarehouseArchived = warehouseStock?.warehouse_status === "archived";

  const hasInsufficientStock =
    isWarehouseIssue &&
    items.some((item) => {
      const product = products.find(
        (candidate) => candidate.id === item.productId,
      );

      if (!product) {
        return false;
      }

      const requestedQuantity =
        parseNonNegativeNumber(item.issueQuantity) *
          Number(product.units_per_issue_unit) +
        parseNonNegativeNumber(item.looseQuantity);

      const availableQuantity = getWarehouseAvailableQuantity(
        warehouseStock,
        product.id,
      );

      return exceedsWarehouseAvailableStock(
        requestedQuantity,
        availableQuantity,
      );
    });

  const selectedProductIds = useMemo(
    () => new Set(items.map((item) => item.productId).filter(Boolean)),
    [items],
  );

  const sourceLabel =
    movementType === "warehouse_issue" ? "Warehouse" : "Driver / Van";

  const destinationLabel =
    movementType === "warehouse_issue" ? "Driver / Van" : "Warehouse";

  function updateItem(id: string, updates: Partial<TransferItemState>) {
    setItems((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              ...updates,
            }
          : item,
      ),
    );

    setError(null);
    setSuccess(null);
  }

  function addItem() {
    setItems((current) => [...current, createTransferItem()]);

    setError(null);
    setSuccess(null);
  }

  function removeItem(id: string) {
    setItems((current) => {
      if (current.length === 1) {
        return current;
      }

      return current.filter((item) => item.id !== id);
    });

    setError(null);
    setSuccess(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError(null);
    setSuccess(null);

    if (!warehouseId) {
      setError("Select a warehouse.");
      return;
    }

    if (!driverId) {
      setError("Select a driver.");
      return;
    }

    if (submitting) {
      return;
    }

    if (isWarehouseArchived) {
      setError("Archived warehouses cannot process inventory transfers.");

      return;
    }

    if (isWarehouseIssue && isStockUnavailable) {
      setError("Warehouse stock must be loaded before issuing inventory.");

      return;
    }

    const transferItems = [];

    for (const item of items) {
      const product = products.find(
        (candidate) => candidate.id === item.productId,
      );

      if (!product) {
        setError("Select a product for every transfer item.");
        return;
      }

      let issueQuantity: number;
      let looseQuantity: number;
      let normalizedQuantity: number;

      try {
        issueQuantity = parseWarehouseStockQuantity(
          item.issueQuantity.trim() || "0",
          "Package quantity",
          false,
        );

        looseQuantity = parseWarehouseStockQuantity(
          item.looseQuantity.trim() || "0",
          "Loose quantity",
          product.allows_partial_base_unit,
        );

        normalizedQuantity = calculateWarehouseReceiptQuantity(
          issueQuantity,
          looseQuantity,
          Number(product.units_per_issue_unit),
        );

        if (
          !product.allows_partial_base_unit &&
          !Number.isInteger(normalizedQuantity)
        ) {
          throw new Error("Partial base-unit quantities are not allowed.");
        }
      } catch (validationError) {
        setError(
          `${product.name}: ${
            validationError instanceof Error
              ? validationError.message
              : "Invalid transfer quantity."
          }`,
        );

        return;
      }

      if (normalizedQuantity <= 0) {
        setError(
          `${product.name}: transfer quantity must be greater than zero.`,
        );
        return;
      }

      if (!product.allows_loose_units && looseQuantity > 0) {
        setError(
          `${product.name}: loose ${
            product.base_unit ?? "unit"
          } quantities are not allowed.`,
        );
        return;
      }

      if (!Number.isInteger(issueQuantity)) {
        setError(`${product.name}: package quantity must be a whole number.`);
        return;
      }

      if (
        !product.allows_partial_base_unit &&
        !Number.isInteger(looseQuantity)
      ) {
        setError(
          `${product.name}: partial base-unit quantities are not allowed.`,
        );
        return;
      }

      if (isWarehouseIssue) {
        const availableQuantity = getWarehouseAvailableQuantity(
          warehouseStock,
          product.id,
        );

        if (
          availableQuantity !== null &&
          exceedsWarehouseAvailableStock(normalizedQuantity, availableQuantity)
        ) {
          setError(
            `${product.name}: insufficient warehouse stock. Available: ${formatQuantity(
              availableQuantity,
            )} ${product.base_unit}. Requested: ${formatQuantity(
              normalizedQuantity,
            )} ${product.base_unit}.`,
          );

          return;
        }
      }

      transferItems.push({
        productId: product.id,
        issueQuantity,
        looseQuantity,
      });
    }

    const productIds = transferItems.map((item) => item.productId);

    if (new Set(productIds).size !== productIds.length) {
      setError("The same product cannot be added more than once.");
      return;
    }

    setSubmitting(true);

    try {
      const result = await recordWarehouseTransferAction({
        movementType,
        warehouseId,
        driverId,
        items: transferItems,
      });

      setItems([createTransferItem()]);
      refreshWarehouseStock();
      refreshDriverStock();

      setSuccess(
        movementType === "warehouse_issue"
          ? `${result.movementIds.length} product${
              result.movementIds.length === 1 ? "" : "s"
            } issued to driver successfully.`
          : `${result.movementIds.length} product${
              result.movementIds.length === 1 ? "" : "s"
            } returned to warehouse successfully.`,
      );
    } catch (submitError) {
      refreshWarehouseStock();
      refreshDriverStock();

      setError(
        submitError instanceof Error
          ? submitError.message
          : "Unable to record the inventory transfer.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const canAddProduct = selectedProductIds.size < products.length;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="rounded-2xl border border-latte-200 bg-crema-0 p-5 shadow-sm sm:p-6"
      >
        <div>
          <h2 className="text-lg font-semibold text-espresso-950">
            Record transfer
          </h2>

          <p className="mt-1 text-sm text-steam-400">
            Select the custody direction and add one or more inventory products.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2 rounded-xl bg-latte-100 p-1">
          <TransferTypeButton
            active={movementType === "warehouse_issue"}
            disabled={submitting}
            onClick={() => {
              setMovementType("warehouse_issue");
              setError(null);
              setSuccess(null);
            }}
          >
            Issue to driver
          </TransferTypeButton>

          <TransferTypeButton
            active={movementType === "warehouse_return"}
            disabled={submitting}
            onClick={() => {
              setMovementType("warehouse_return");
              setError(null);
              setSuccess(null);
            }}
          >
            Return to warehouse
          </TransferTypeButton>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <label className="grid gap-2">
            <span className="text-sm font-medium text-espresso-950">
              Warehouse
            </span>

            <select
              disabled={submitting}
              value={warehouseId}
              onChange={(event) => {
                setWarehouseId(event.target.value);
                setError(null);
                setSuccess(null);
              }}
              className={inputClass}
            >
              <option value="">Select warehouse</option>

              {warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                  {warehouse.region ? ` — ${warehouse.region}` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-2">
            <span className="text-sm font-medium text-espresso-950">
              Driver / Van
            </span>

            <select
              disabled={submitting}
              value={driverId}
              onChange={(event) => {
                setDriverId(event.target.value);
                setError(null);
                setSuccess(null);
              }}
              className={inputClass}
            >
              <option value="">Select driver</option>

              {drivers.map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.full_name}
                  {driver.region ? ` — ${driver.region}` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        {warehouseId && (
          <div className="mt-5">
            {isStockLoading ? (
              <div
                role="status"
                className="rounded-xl border border-latte-200 bg-latte-50 p-4 text-sm text-steam-400"
              >
                Loading warehouse stock...
              </div>
            ) : stockError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-4"
              >
                <p className="text-sm text-red-800">{stockError}</p>

                <button
                  type="button"
                  onClick={refreshWarehouseStock}
                  disabled={submitting}
                  className="mt-2 text-sm font-medium text-red-700 underline"
                >
                  Retry loading stock
                </button>
              </div>
            ) : warehouseStock && !warehouseStock.is_initialized ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-medium text-amber-900">
                  Warehouse stock is not initialized
                </p>

                <p className="mt-1 text-sm text-amber-800">
                  Confirmed stock availability is not yet available. Existing
                  inventory transfer rules remain applicable until opening stock
                  is initialized.
                </p>
              </div>
            ) : warehouseStock ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-sm font-medium text-emerald-800">
                  Warehouse stock availability loaded
                </p>

                <button
                  type="button"
                  onClick={refreshWarehouseStock}
                  disabled={submitting}
                  className="text-sm font-medium text-emerald-800 underline disabled:opacity-50"
                >
                  Refresh stock
                </button>
              </div>
            ) : null}
          </div>
        )}

        <div className="mt-7">
          <div>
            <h3 className="font-semibold text-espresso-950">Products</h3>

            <p className="mt-1 text-sm text-steam-400">
              Enter package and loose quantities separately for each product.
            </p>
          </div>

          <div className="mt-4 grid gap-4">
            {items.map((item, index) => (
              <TransferProductCard
                key={item.id}
                item={item}
                index={index}
                products={products}
                selectedProductIds={selectedProductIds}
                canRemove={items.length > 1}
                onChange={(updates) => {
                  updateItem(item.id, updates);
                }}
                onRemove={() => {
                  removeItem(item.id);
                }}
                warehouseStock={warehouseStock}
                movementType={movementType}
                disabled={submitting}
                driverSelected={Boolean(driverId)}
                driverStockAvailable={driverStockAvailable}
                driverStockProduct={driverStockByProductId.get(item.productId) ?? null}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={addItem}
            disabled={!canAddProduct || submitting}
            className="mt-4 inline-flex min-h-10 items-center justify-center rounded-xl border border-latte-200 bg-crema-0 px-4 py-2 text-sm font-medium text-espresso-950 transition hover:bg-latte-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            + Add Product
          </button>
        </div>

        {error ? (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {success ? (
          <div className="mt-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={
            submitting ||
            isWarehouseArchived ||
            (isWarehouseIssue && (isStockUnavailable || hasInsufficientStock))
          }
          className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-espresso-950 px-5 py-3 text-sm font-semibold text-crema-50 transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {submitting
            ? "Recording transfer..."
            : movementType === "warehouse_issue"
              ? "Issue inventory to driver"
              : "Record warehouse return"}
        </button>
      </form>

      <aside className="grid h-fit min-w-0 gap-4">
        <section className="rounded-2xl border border-latte-200 bg-crema-0 p-5">
          <h2 className="font-semibold text-espresso-950">Custody movement</h2>

          <div className="mt-5 grid gap-3">
            <CustodyBox label="From" value={sourceLabel} />

            <div className="text-center text-xl text-copper-600">↓</div>

            <CustodyBox label="To" value={destinationLabel} />
          </div>

          <p className="mt-5 text-xs leading-5 text-steam-400">
            Each product creates its own immutable inventory movement. A
            multi-product transfer is recorded atomically.
          </p>
        </section>

        <DriverInventoryStockCard
          key={driverId}
          driverId={driverId}
          driverName={driverName}
          data={driverStock}
          error={driverStockError}
          isLoading={isDriverStockLoading}
          onRefresh={refreshDriverStock}
          disabled={submitting}
        />
      </aside>
    </div>
  );
}

function TransferProductCard({
  item,
  index,
  products,
  selectedProductIds,
  canRemove,
  onChange,
  onRemove,
  warehouseStock,
  movementType,
  disabled,
  driverSelected,
  driverStockAvailable,
  driverStockProduct,
}: {
  item: TransferItemState;
  index: number;
  products: WarehouseTransferProduct[];
  selectedProductIds: Set<string>;
  canRemove: boolean;
  onChange: (updates: Partial<TransferItemState>) => void;
  onRemove: () => void;
  warehouseStock: WarehouseStockOverview | null;
  movementType: WarehouseTransferType;
  disabled: boolean;
  driverSelected: boolean;
  driverStockAvailable: boolean;
  driverStockProduct: DriverTransferStockProduct | null;
}) {
  const product =
    products.find((candidate) => candidate.id === item.productId) ?? null;

  const issueQuantity = parseNonNegativeNumber(item.issueQuantity);

  const looseQuantity = parseNonNegativeNumber(item.looseQuantity);

  const normalizedQuantity = product
    ? issueQuantity * Number(product.units_per_issue_unit) + looseQuantity
    : 0;

  const availableQuantity = product
    ? getWarehouseAvailableQuantity(warehouseStock, product.id)
    : null;

  const isWarehouseIssue = movementType === "warehouse_issue";

  const insufficientStock =
    isWarehouseIssue &&
    exceedsWarehouseAvailableStock(normalizedQuantity, availableQuantity);

  const projectedQuantity =
    availableQuantity === null
      ? null
      : (Math.round(availableQuantity * 1000) +
          (isWarehouseIssue ? -1 : 1) * Math.round(normalizedQuantity * 1000)) /
        1000;

  const currentDriverQuantity =
    driverStockAvailable && driverStockProduct?.baseUnit === product?.base_unit
      ? driverStockProduct?.expectedQuantity ?? null
      : null;

  const projectedDriverQuantity = getProjectedDriverQuantity(
    currentDriverQuantity,
    normalizedQuantity,
    movementType,
  );

  return (
    <fieldset disabled={disabled} className="min-w-0 rounded-2xl border border-latte-200 bg-latte-50 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-4">
        <div className="text-sm font-semibold text-espresso-950">
          Product {index + 1}
        </div>

        {canRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="text-sm font-medium text-red-600 transition hover:text-red-700"
          >
            Remove
          </button>
        ) : null}
      </div>

      <label className="mt-4 grid gap-2">
        <span className="text-sm font-medium text-espresso-950">Product</span>

        <select
          value={item.productId}
          onChange={(event) => {
            onChange({
              productId: event.target.value,
              issueQuantity: "0",
              looseQuantity: "0",
            });
          }}
          className={inputClass}
        >
          <option value="">Select product</option>

          {products.map((candidate) => {
            const alreadySelected =
              selectedProductIds.has(candidate.id) &&
              candidate.id !== item.productId;

            return (
              <option
                key={candidate.id}
                value={candidate.id}
                disabled={alreadySelected}
              >
                {candidate.sku ? `${candidate.sku} — ` : ""}
                {candidate.name}
              </option>
            );
          })}
        </select>
      </label>

      {product ? (
        <>
          <div className="mt-4 rounded-xl border border-latte-200 bg-crema-0 p-4">
            <div className="font-medium text-espresso-950">{product.name}</div>

            {product.package_description ? (
              <div className="mt-1 text-sm text-steam-400">
                {product.package_description}
              </div>
            ) : null}

            <div className="mt-2 text-xs text-steam-400">
              1 {product.issue_unit} = {product.units_per_issue_unit}{" "}
              {pluralize(
                product.base_unit ?? "unit",
                Number(product.units_per_issue_unit),
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2">
              <span className="text-sm font-medium text-espresso-950">
                {capitalize(product.issue_unit ?? "Package")} quantity
              </span>

              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={item.issueQuantity}
                onChange={(event) => {
                  onChange({
                    issueQuantity: event.target.value,
                  });
                }}
                className={inputClass}
              />
            </label>

            {product.allows_loose_units ? (
              <label className="grid gap-2">
                <span className="text-sm font-medium text-espresso-950">
                  Loose {pluralize(product.base_unit ?? "unit", 2)}
                </span>

                <input
                  type="number"
                  min="0"
                  step={product.allows_partial_base_unit ? "any" : "1"}
                  inputMode="decimal"
                  value={item.looseQuantity}
                  onChange={(event) => {
                    onChange({
                      looseQuantity: event.target.value,
                    });
                  }}
                  className={inputClass}
                />
              </label>
            ) : null}
          </div>

          <div className="mt-4 rounded-xl bg-copper-50 px-4 py-3">
            <div className="text-xs font-medium uppercase tracking-wide text-copper-700">
              Total transfer
            </div>

            <div className="mt-1 text-lg font-semibold text-espresso-950">
              {formatQuantity(normalizedQuantity)}{" "}
              {pluralize(product.base_unit ?? "unit", normalizedQuantity)}
            </div>
          </div>
          {warehouseStock?.is_initialized && (
            <div
              className={`mt-3 rounded-xl border p-4 ${
                insufficientStock
                  ? "border-red-200 bg-red-50"
                  : "border-latte-200 bg-crema-0"
              }`}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-steam-400">
                    Current warehouse stock
                  </p>

                  <p className="mt-1 font-semibold tabular-nums text-espresso-950">
                    {availableQuantity === null
                      ? "—"
                      : formatQuantity(availableQuantity)}{" "}
                    {product.base_unit}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-steam-400">
                    Projected warehouse stock
                  </p>

                  <p
                    className={`mt-1 font-semibold tabular-nums ${
                      insufficientStock ? "text-red-700" : "text-espresso-950"
                    }`}
                  >
                    {projectedQuantity === null
                      ? "—"
                      : formatQuantity(projectedQuantity)}{" "}
                    {product.base_unit}
                  </p>
                </div>
              </div>

              {insufficientStock && (
                <p
                  role="alert"
                  className="mt-3 text-sm font-medium text-red-700"
                >
                  Insufficient warehouse stock. Reduce the requested quantity
                  before submitting this transfer.
                </p>
              )}

              {!insufficientStock && (
                <p className="mt-3 text-xs text-steam-400">
                  Projected stock is an estimate. Final availability is
                  validated when the transfer is recorded.
                </p>
              )}
            </div>
          )}

          {driverSelected ? (
            <div className="mt-3 rounded-xl border border-latte-200 bg-crema-0 p-4">
              {!driverStockAvailable ? (
                <p className="text-xs text-steam-400">
                  Current driver inventory is unavailable while loading or after a failed refresh.
                </p>
              ) : driverStockProduct?.unitMismatch ||
                (driverStockProduct && driverStockProduct.baseUnit !== product.base_unit) ? (
                <p className="text-xs font-medium text-amber-800">
                  Driver stock has a unit mismatch. Verify product configuration and reconcile stock.
                </p>
              ) : currentDriverQuantity === null ? (
                <p className="text-xs text-amber-800">
                  Driver stock is not reconciled. A reliable projected balance is unavailable.
                </p>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-steam-400">Current driver stock</p>
                      <p className="mt-1 font-semibold tabular-nums text-espresso-950">
                        {formatQuantity(currentDriverQuantity)} {product.base_unit}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-steam-400">Projected driver stock</p>
                      <p className={`mt-1 font-semibold tabular-nums ${
                        projectedDriverQuantity !== null && projectedDriverQuantity < 0
                          ? "text-amber-800"
                          : "text-espresso-950"
                      }`}>
                        {projectedDriverQuantity === null
                          ? "—"
                          : `${formatQuantity(projectedDriverQuantity)} ${product.base_unit}`}
                      </p>
                    </div>
                  </div>

                  {projectedDriverQuantity !== null && projectedDriverQuantity < 0 ? (
                    <p className="mt-3 text-xs font-medium text-amber-800">
                      This transfer would leave a negative expected driver balance.
                      Verify the physical stock and reconcile any discrepancy.
                    </p>
                  ) : (
                    <p className="mt-3 text-xs text-steam-400">
                      Projected driver balance is an estimate.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : null}
        </>
      ) : null}
    </fieldset>
  );
}

function TransferTypeButton({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        "rounded-lg px-3 py-2.5 text-sm font-medium transition disabled:opacity-50",
        active
          ? "bg-crema-0 text-espresso-950 shadow-sm"
          : "text-steam-400 hover:text-espresso-950",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function CustodyBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-latte-100 p-4">
      <div className="text-xs uppercase tracking-wide text-steam-400">
        {label}
      </div>

      <div className="mt-1 font-medium text-espresso-950">{value}</div>
    </div>
  );
}

function parseNonNegativeNumber(value: string): number {
  if (!value.trim()) {
    return 0;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }

  return parsed;
}

function capitalize(value: string): string {
  if (!value) {
    return value;
  }

  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatQuantity(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : String(Number(value.toFixed(3)));
}

function pluralize(unit: string, quantity: number): string {
  if (quantity === 1) {
    return unit;
  }

  if (
    unit.endsWith("s") ||
    unit.endsWith("x") ||
    unit.endsWith("ch") ||
    unit.endsWith("sh")
  ) {
    return `${unit}es`;
  }

  return `${unit}s`;
}
