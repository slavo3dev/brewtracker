import "server-only";
import type { Database } from "@brewtracker/types";

import { createClient } from "@/lib/supabase/server";
import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";

import {
  WAREHOUSE_PAGE_SIZE,
} from "./warehouse.constants";

import {
  buildWarehouseSearchPattern,
} from "./warehouse.utils";

import type {
  WarehouseFilters,
  WarehouseListResult,
  WarehouseStatistics,
  ManagedWarehouse,
  WarehouseFormInput,
  UpdateWarehouseInput,
  WarehouseOperation,
} from "./warehouse.types";

import {
  validateCreateWarehouse,
  validateUpdateWarehouse,
  validateWarehouseOperation,
} from "./warehouse.validation";

type WarehouseFunctions =
  Database["public"]["Functions"];

type WarehouseMetadataRpc =
  | "warehouse_management_create"
  | "warehouse_management_update";

type NullableWarehouseRpcField =
  | "p_address"
  | "p_city"
  | "p_contact_person"
  | "p_contact_phone"
  | "p_notes"
  | "p_latitude"
  | "p_longitude";

type NullableWarehouseRpcArgs<
  T extends WarehouseMetadataRpc,
> = {
  [K in keyof WarehouseFunctions[T]["Args"]]:
    K extends NullableWarehouseRpcField
      ? WarehouseFunctions[T]["Args"][K] | null
      : WarehouseFunctions[T]["Args"][K];
};

/**
 * PostgreSQL accepts NULL for optional warehouse metadata,
 * but generated Supabase RPC argument types omit nullability.
 *
 * Preserve explicit null values when creating or updating
 * warehouse metadata.
 */
function toWarehouseRpcArgs<
  T extends WarehouseMetadataRpc,
>(
  args: NullableWarehouseRpcArgs<T>,
): WarehouseFunctions[T]["Args"] {
  return args as WarehouseFunctions[T]["Args"];
}

const WAREHOUSE_SELECT = `
  *,
  warehouse_inventory_products(count)
`;

export async function getManagedWarehouses(
  filters: WarehouseFilters,
): Promise<WarehouseListResult> {
  const profile = await requireInventoryManager();
  const supabase = await createClient();

  if (
    profile.role === "manager" &&
    !profile.region?.trim()
  ) {
    return {
      warehouses: [],
      total: 0,
      page: filters.page,
      pageSize: WAREHOUSE_PAGE_SIZE,
      totalPages: 1,
    };
  }

  let query = supabase
    .from("warehouses")
    .select(WAREHOUSE_SELECT, {
      count: "exact",
    });

  if (profile.role === "manager") {
    query = query.eq(
      "region",
      profile.region!,
    );
  }

  if (filters.search) {
    const pattern =
      buildWarehouseSearchPattern(
        filters.search,
      );

    query = query.or(
      [
        `name.ilike.${pattern}`,
        `code.ilike.${pattern}`,
        `address.ilike.${pattern}`,
        `city.ilike.${pattern}`,
      ].join(","),
    );
  }

  if (filters.status !== "all") {
    query = query.eq(
      "status",
      filters.status,
    );
  }

  if (
    profile.role === "ceo" &&
    filters.region
  ) {
    query = query.eq(
      "region",
      filters.region,
    );
  }

  const from =
    (filters.page - 1) * WAREHOUSE_PAGE_SIZE;

  const to =
    from + WAREHOUSE_PAGE_SIZE - 1;

  const result = await query
    .order("name", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to);

  if (result.error) {
    throw new Error(
      `Unable to load warehouses: ${result.error.message}`,
    );
  }

  const warehouses: ManagedWarehouse[] = (
    result.data ?? []
  ).map(
    ({
      warehouse_inventory_products,
      ...warehouse
    }) => ({
      ...warehouse,

      assignedProductCount:
        warehouse_inventory_products?.[0]
          ?.count ?? 0,
    }),
  );

  const total = result.count ?? 0;

  return {
    warehouses,
    total,
    page: filters.page,
    pageSize: WAREHOUSE_PAGE_SIZE,

    totalPages: Math.max(
      1,
      Math.ceil(
        total / WAREHOUSE_PAGE_SIZE,
      ),
    ),
  };
}

export async function getWarehouseStatistics():
  Promise<WarehouseStatistics> {
  const profile = await requireInventoryManager();
  const supabase = await createClient();

  if (
    profile.role === "manager" &&
    !profile.region?.trim()
  ) {
    return {
      total: 0,
      active: 0,
      archived: 0,
    };
  }

  function buildCountQuery() {
    let query = supabase
      .from("warehouses")
      .select("id", {
        count: "exact",
        head: true,
      });

    if (profile.role === "manager") {
      query = query.eq(
        "region",
        profile.region!,
      );
    }

    return query;
  }

  const [total, active, archived] =
    await Promise.all([
      buildCountQuery(),

      buildCountQuery()
        .eq("status", "active"),

      buildCountQuery()
        .eq("status", "archived"),
    ]);

  for (const result of [
    total,
    active,
    archived,
  ]) {
    if (result.error) {
      throw new Error(
        `Unable to load warehouse statistics: ${result.error.message}`,
      );
    }
  }

  return {
    total: total.count ?? 0,
    active: active.count ?? 0,
    archived: archived.count ?? 0,
  };
}

export async function getWarehouseRegions():
  Promise<string[]> {
  const profile = await requireInventoryManager();

  if (profile.role === "manager") {
    return profile.region?.trim()
      ? [profile.region]
      : [];
  }

  const supabase = await createClient();

  const pageSize = 500;
  const regions = new Set<string>();

  let offset = 0;

  while (true) {
    const result = await supabase
      .from("warehouses")
      .select("region")
      .not("region", "is", null)
      .neq("region", "")
      .order("region", {
        ascending: true,
      })
      .order("id", {
        ascending: true,
      })
      .range(
        offset,
        offset + pageSize - 1,
      );

    if (result.error) {
      throw new Error(
        `Unable to load warehouse regions: ${result.error.message}`,
      );
    }

    const rows = result.data ?? [];

    for (const row of rows) {
      if (row.region?.trim()) {
        regions.add(row.region);
      }
    }

    if (rows.length < pageSize) {
      break;
    }

    offset += pageSize;
  }

  return Array.from(regions).sort(
    (a, b) => a.localeCompare(b),
  );
}

export function getWarehouseDatabaseError(error: {
  code?: string;
  message: string;
}): Error {
  switch (error.code) {
    case "23505":
      return new Error(
        "A warehouse with this code already exists.",
      );

    case "42501":
      return new Error(
        "You do not have permission to perform this operation.",
      );

    case "55P03":
    case "40P01":
    case "40001":
      return new Error(
        "Another operation is modifying this warehouse. Please try again.",
      );

    case "23503":
    case "23514":
    case "22023":
    case "P0001":
      return new Error(error.message);

    case "23503":
    case "23514":
    case "22023":
    case "22003":
    case "P0001":
      return new Error(error.message);

    default:
      console.error("Warehouse database error:", error);

      return new Error(
        "Unable to complete the warehouse operation. Please try again.",
      );
  }
}

export async function createWarehouse(
  input: WarehouseFormInput,
): Promise<void> {
  const profile = await requireInventoryManager();
  const supabase = await createClient();

  const values = validateCreateWarehouse(input);

  if (
    profile.role === "manager" &&
    (
      !profile.region?.trim() ||
      values.region !== profile.region
    )
  ) {
    throw new Error(
      "You can only create warehouses in your assigned region.",
    );
  }

  const { error } = await supabase.rpc(
    "warehouse_management_create",
    toWarehouseRpcArgs<"warehouse_management_create">({
      p_name: values.name,
      p_code: values.code,
      p_region: values.region,
      p_address: values.address,
      p_city: values.city,
      p_contact_person: values.contactPerson,
      p_contact_phone: values.contactPhone,
      p_notes: values.notes,
      p_latitude: values.latitude,
      p_longitude: values.longitude,
      p_geofence_radius_meters:
        values.geofenceRadiusMeters,
    }),
  );

  if (error) {
    throw getWarehouseDatabaseError(error);
  }
}

export async function updateWarehouse(
  input: UpdateWarehouseInput,
): Promise<void> {
  const profile = await requireInventoryManager();
  const supabase = await createClient();

  const values = validateUpdateWarehouse(input);

  if (
    profile.role === "manager" &&
    (
      !profile.region?.trim() ||
      values.region !== profile.region
    )
  ) {
    throw new Error(
      "You can only manage warehouses in your assigned region.",
    );
  }

  const { error } = await supabase.rpc(
    "warehouse_management_update",
    toWarehouseRpcArgs<"warehouse_management_update">({
      p_warehouse_id: values.warehouseId,
      p_name: values.name,
      p_code: values.code,
      p_region: values.region,
      p_address: values.address,
      p_city: values.city,
      p_contact_person: values.contactPerson,
      p_contact_phone: values.contactPhone,
      p_notes: values.notes,
      p_latitude: values.latitude,
      p_longitude: values.longitude,
      p_geofence_radius_meters:
        values.geofenceRadiusMeters,
    }),
  );

  if (error) {
    throw getWarehouseDatabaseError(error);
  }
}

export async function executeWarehouseOperation(
  input: WarehouseOperation,
): Promise<void> {
  const profile = await requireInventoryManager();
  const supabase = await createClient();

  const operation =
    validateWarehouseOperation(input);

  if (
    profile.role === "manager" &&
    !profile.region?.trim()
  ) {
    throw new Error(
      "You must have an assigned region to manage warehouses.",
    );
  }

  switch (operation.type) {
    case "archive": {
      const { error } = await supabase.rpc(
        "warehouse_management_archive",
        {
          p_warehouse_id:
            operation.warehouseId,
          p_reason:
            operation.reason,
          p_confirm_physical_stock_empty:
            operation.confirmPhysicalStockEmpty,
        },
      );

      if (error) {
        throw getWarehouseDatabaseError(error);
      }

      return;
    }

    case "restore": {
      const { error } = await supabase.rpc(
        "warehouse_management_restore",
        {
          p_warehouse_id:
            operation.warehouseId,
          p_reason:
            operation.reason,
        },
      );

      if (error) {
        throw getWarehouseDatabaseError(error);
      }

      return;
    }

    case "delete": {
      if (profile.role !== "ceo") {
        throw new Error(
          "Only the CEO can permanently delete warehouses.",
        );
      }

      const { error } = await supabase.rpc(
        "warehouse_management_delete",
        {
          p_warehouse_id:
            operation.warehouseId,
          p_confirmation:
            operation.confirmation,
          p_reason:
            operation.reason,
        },
      );

      if (error) {
        throw getWarehouseDatabaseError(error);
      }

      return;
    }
  }
}