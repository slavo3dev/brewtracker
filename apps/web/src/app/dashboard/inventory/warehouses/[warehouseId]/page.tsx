import { notFound } from "next/navigation";

import {
  requireInventoryManager,
} from "@/lib/auth/require-inventory-manager";

import {
  getWarehouseDetails,
} from "@/lib/inventory/warehouses/warehouse-details.service";

import {
  getWarehouseRegions,
} from "@/lib/inventory/warehouses/warehouse.service";

import {
  getWarehouseProductsData,
} from "@/lib/inventory/warehouses/warehouse-product.service";

import {
  getWarehouseStockOverview,
} from "@/lib/inventory/warehouses/warehouse-stock.service";

import {
  parseWarehouseDetailsTab,
  parseWarehouseMovementFilters,
  parseWarehouseHistoryFilters,
  type WarehouseDetailsSearchParams,
} from "@/lib/inventory/warehouses/warehouse-details-search-params";

import {
  WarehouseDetails,
} from "./_components/warehouse-details";

import {
  getWarehouseMovements,
} from "@/lib/inventory/warehouses/warehouse-movements.service";

import {
  getWarehouseHistory,
} from "@/lib/inventory/warehouses/warehouse-history.service";

import {
  getWarehouseMachines,
} from "@/lib/inventory/warehouses/warehouse-machines.service";

type Props = {
  params: Promise<{
    warehouseId: string;
  }>;

  searchParams: Promise<WarehouseDetailsSearchParams>;
};

export default async function WarehouseDetailsPage({
  params,
  searchParams,
}: Props) {
  const profile = await requireInventoryManager();

  const [
    { warehouseId },
    resolvedSearchParams,
  ] = await Promise.all([
    params,
    searchParams,
  ]);

  const activeTab = parseWarehouseDetailsTab(
    resolvedSearchParams.tab,
  );

  const movementFilters =
    parseWarehouseMovementFilters(
      resolvedSearchParams,
    );

  const historyFilters =
    parseWarehouseHistoryFilters(
      resolvedSearchParams,
    );

  const warehouse = await getWarehouseDetails(
    warehouseId,
  );

  if (!warehouse) {
    notFound();
  }

  const [
    regions,
    productsData,
    stockData,
    movementsData,
    historyData,
    machinesData,
  ] = await Promise.all([
    getWarehouseRegions(),

    getWarehouseProductsData(warehouseId),

    getWarehouseStockOverview(warehouseId),

    activeTab === "movements"
      ? getWarehouseMovements(
          warehouseId,
          movementFilters,
        )
      : Promise.resolve(null),

    activeTab === "history"
      ? getWarehouseHistory(
          warehouseId,
          historyFilters,
        )
      : Promise.resolve(null),

    activeTab === "machines"
      ? getWarehouseMachines(warehouseId)
      : Promise.resolve(null),
  ]);

  return (
    <main className="mx-auto max-w-screen-2xl px-6 py-10">
      <WarehouseDetails
        warehouse={warehouse}
        regions={regions}
        isCeo={profile.role === "ceo"}
        managerRegion={profile.region ?? null}
        productsData={productsData}
        stockData={stockData}
        userId={profile.id}
        activeTab={activeTab}
        movementsData={movementsData}
        movementFilters={movementFilters}
        historyData={historyData}
        historyFilters={historyFilters}
        machinesData={machinesData}
      />
    </main>
  );
}