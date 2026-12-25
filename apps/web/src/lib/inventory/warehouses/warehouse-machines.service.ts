import "server-only";

import { createClient } from "@/lib/supabase/server";

import {
  requireInventoryManager,
} from "@/lib/auth/require-inventory-manager";

import {
  isUuid,
} from "./warehouse.validation";

import type {
  Machine,
} from "@/lib/inventory/machines/machine.types";

const WAREHOUSE_MACHINES_BATCH_SIZE = 100;

export async function getWarehouseMachines(
  warehouseId: string,
): Promise<Machine[]> {
  const profile = await requireInventoryManager();

  if (!isUuid(warehouseId)) {
    throw new Error("Invalid warehouse ID.");
  }

  if (
    profile.role === "manager" &&
    !profile.region?.trim()
  ) {
    throw new Error(
      "You do not have access to this warehouse.",
    );
  }

  const supabase = await createClient();

  // Verify warehouse access.

  let warehouseQuery = supabase
    .from("warehouses")
    .select("id, region")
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
      `Unable to verify warehouse access: ${warehouseResult.error.message}`,
    );
  }

  if (!warehouseResult.data) {
    throw new Error(
      "Warehouse not found or access denied.",
    );
  }

  // Retrieve machines physically assigned
  // to the selected warehouse.

  const machines: Machine[] = [];

  let offset = 0;

  while (true) {
    let machinesQuery = supabase
      .from("machines")
      .select("*")
      .eq("warehouse_id", warehouseId);

    if (profile.role === "manager") {
      machinesQuery = machinesQuery.eq(
        "region",
        profile.region!,
      );
    }

    const result = await machinesQuery
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(
        offset,
        offset +
          WAREHOUSE_MACHINES_BATCH_SIZE -
          1,
      );

    if (result.error) {
      throw new Error(
        `Unable to load warehouse machines: ${result.error.message}`,
      );
    }

    const batch = result.data ?? [];

    machines.push(...batch);

    if (
      batch.length <
      WAREHOUSE_MACHINES_BATCH_SIZE
    ) {
      break;
    }

    offset += WAREHOUSE_MACHINES_BATCH_SIZE;
  }

  return machines;
}