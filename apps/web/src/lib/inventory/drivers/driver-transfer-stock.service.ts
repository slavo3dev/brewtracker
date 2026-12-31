import "server-only";

import { createClient } from "@/lib/supabase/server";

import {
  readArray,
  readBoolean,
  readNullableNumber,
  readNullableString,
  readObject,
  readString,
} from "@/lib/inventory/warehouses/warehouse-stock.service";

import type { DriverTransferStockOverview } from "./driver-transfer-stock.types";

export class DriverTransferStockError extends Error {}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getDriverTransferStock(
  driverId: string,
): Promise<DriverTransferStockOverview> {
  if (typeof driverId !== "string" || !UUID_PATTERN.test(driverId)) {
    throw new DriverTransferStockError("Select a valid driver.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "driver_inventory_get_stock_overview",
    { p_driver_id: driverId },
  );

  if (error) {
    if (error.code === "42501") {
      throw new DriverTransferStockError("You do not have permission to access this driver.");
    }

    if (error.code === "P0002") {
      throw new DriverTransferStockError("This driver's inventory location is not configured.");
    }

    console.error("Driver inventory overview failed:", error.code);
    throw new DriverTransferStockError("Unable to load driver inventory. Please try again.");
  }

  const snapshot = readObject(data);
  const returnedDriverId = readString(snapshot.driverId);
  const asOf = readString(snapshot.asOf);

  if (
    returnedDriverId.toLowerCase() !== driverId.toLowerCase() ||
    !Number.isFinite(Date.parse(asOf))
  ) {
    throw new DriverTransferStockError("Invalid driver inventory response.");
  }

  return {
    driverId: returnedDriverId,
    asOf,
    products: readArray(snapshot.products).map((value) => {
      const row = readObject(value);

      return {
        productId: readString(row.productId),
        sku: readNullableString(row.sku),
        productName: readString(row.productName),
        baseUnit: readString(row.baseUnit),
        isActive: readBoolean(row.isActive),
        baselineAt: readNullableString(row.baselineAt),
        baselineQuantity: readNullableNumber(row.baselineQuantity),
        recordedNetQuantity: readNullableNumber(row.recordedNetQuantity),
        expectedQuantity: readNullableNumber(row.expectedQuantity),
        unitMismatch: readBoolean(row.unitMismatch),
      };
    }),
  };
}
