import "server-only";

import { createClient } from "@/lib/supabase/server";

import {
  requireInventoryManager,
} from "@/lib/auth/require-inventory-manager";

import {
  isUuid,
} from "./warehouse.validation";

import type {
  WarehouseDetails,
} from "./warehouse.types";

export async function getWarehouseDetails(
  warehouseId: string,
): Promise<WarehouseDetails | null> {
  const profile = await requireInventoryManager();

  if (!isUuid(warehouseId)) {
    return null;
  }

  if (
    profile.role === "manager" &&
    !profile.region?.trim()
  ) {
    return null;
  }

  const supabase = await createClient();

  let warehouseQuery = supabase
    .from("warehouses")
    .select("*")
    .eq("id", warehouseId);

  if (profile.role === "manager") {
    warehouseQuery = warehouseQuery.eq(
      "region",
      profile.region!,
    );
  }

  const warehouseResult =
    await warehouseQuery.maybeSingle();

  if (warehouseResult.error) {
    throw new Error(
      `Unable to load warehouse: ${warehouseResult.error.message}`,
    );
  }

  if (!warehouseResult.data) {
    return null;
  }

  const [
    assignedProducts,
    activeProducts,
    inventoryLocation,
  ] = await Promise.all([
    supabase
      .from("warehouse_inventory_products")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("warehouse_id", warehouseId),

    supabase
      .from("warehouse_inventory_products")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("warehouse_id", warehouseId)
      .eq("is_active", true),

    supabase
      .from("inventory_locations")
      .select("id")
      .eq("warehouse_id", warehouseId)
      .eq("location_type", "warehouse")
      .maybeSingle(),
  ]);

  if (assignedProducts.error) {
    throw new Error(
      `Unable to load warehouse product count: ${assignedProducts.error.message}`,
    );
  }

  if (activeProducts.error) {
    throw new Error(
      `Unable to load active warehouse products: ${activeProducts.error.message}`,
    );
  }

  if (inventoryLocation.error) {
    throw new Error(
      `Unable to load warehouse inventory location: ${inventoryLocation.error.message}`,
    );
  }

  return {
    ...warehouseResult.data,

    assignedProductCount:
      assignedProducts.count ?? 0,

    activeProductCount:
      activeProducts.count ?? 0,

    inventoryLocationId:
      inventoryLocation.data?.id ?? null,
  };
}