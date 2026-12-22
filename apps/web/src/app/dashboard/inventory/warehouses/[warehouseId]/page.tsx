import { notFound } from "next/navigation";

import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";

import { getWarehouseDetails } from "@/lib/inventory/warehouses/warehouse-details.service";

import { getWarehouseRegions } from "@/lib/inventory/warehouses/warehouse.service";

import { getWarehouseProductsData } from "@/lib/inventory/warehouses/warehouse-product.service";

import { getWarehouseStockOverview } from "@/lib/inventory/warehouses/warehouse-stock.service";

import { WarehouseDetails } from "./_components/warehouse-details";

type Props = {
  params: Promise<{
    warehouseId: string;
  }>;
};

export default async function WarehouseDetailsPage({ params }: Props) {
  const profile = await requireInventoryManager();

  const { warehouseId } = await params;

  const warehouse = await getWarehouseDetails(warehouseId);

  if (!warehouse) {
    notFound();
  }

  const [regions, productsData, stockData] = await Promise.all([
    getWarehouseRegions(),
    getWarehouseProductsData(warehouseId),
    getWarehouseStockOverview(warehouseId),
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
      />
    </main>
  );
}
