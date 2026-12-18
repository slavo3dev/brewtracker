import { redirect } from "next/navigation";

import {
  requireInventoryManager,
} from "@/lib/auth/require-inventory-manager";

import {
  getManagedWarehouses,
  getWarehouseRegions,
  getWarehouseStatistics,
} from "@/lib/inventory/warehouses/warehouse.service";

import {
  parseWarehouseFilters,
} from "@/lib/inventory/warehouses/warehouse.validation";

import {
  WAREHOUSES_PATH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import {
  buildWarehouseSearchParams,
} from "@/lib/inventory/warehouses/warehouse.utils";

import {
  WarehouseManagement,
} from "./_components/warehouse-management";

type Props = {
  searchParams: Promise<
    Record<
      string,
      string | string[] | undefined
    >
  >;
};

export default async function WarehousesPage({
  searchParams,
}: Props) {
  const profile =
    await requireInventoryManager();

  const params = await searchParams;

  const filters =
    parseWarehouseFilters(params);

  const showRegionFilter =
    profile.role === "ceo";

  if (!showRegionFilter) {
    filters.region = "";
  }

  const [result, regions, statistics] =
    await Promise.all([
      getManagedWarehouses(filters),
      getWarehouseRegions(),
      getWarehouseStatistics(),
    ]);

  if (result.page > result.totalPages) {
    const query =
      buildWarehouseSearchParams({
        ...filters,
        page: result.totalPages,
      }).toString();

    redirect(
      query
        ? `${WAREHOUSES_PATH}?${query}`
        : WAREHOUSES_PATH,
    );
  }

  return (
    <main className="mx-auto max-w-screen-2xl px-6 py-10">
      <WarehouseManagement
        result={result}
        filters={filters}
        regions={regions}
        statistics={statistics}
        showRegionFilter={showRegionFilter}
        managerRegion={profile.region ?? null}
      />
    </main>
  );
}