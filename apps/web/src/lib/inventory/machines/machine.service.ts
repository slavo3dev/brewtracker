import "server-only";

import { createClient } from "@/lib/supabase/server";
import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";

import { MACHINE_PAGE_SIZE } from "./machine.constants";

import type {
  MachineFilters,
  MachineListResult,
  MachineDestination,
} from "./machine.types";

const MACHINE_SELECT = `
  *,
  client:clients!machines_client_id_fkey(id, name),
  warehouse:warehouses!machines_warehouse_id_fkey(id, name)
`;

/**
 * Escape PostgREST filter syntax and SQL LIKE wildcards.
 */
function buildSearchPattern(search: string): string {
  const escaped = search.replace(
    /[\\%_]/g,
    "\\$&",
  );

  const pattern = `%${escaped}%`;

  return `"${pattern
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')}"`;
}

export async function getManagedMachines(
  filters: MachineFilters,
): Promise<MachineListResult> {
  await requireInventoryManager();

  const supabase = await createClient();

  function buildQuery() {
    let query = supabase
      .from("machines")
      .select(MACHINE_SELECT, { count: "exact" });

    if (filters.search) {
      const pattern = buildSearchPattern(
        filters.search,
      );

      query = query.or(
        [
          `name.ilike.${pattern}`,
          `model.ilike.${pattern}`,
          `serial_number.ilike.${pattern}`,
          `qr_code.ilike.${pattern}`,
        ].join(","),
      );
    }

    if (filters.status !== "all") {
      query = query.eq("status", filters.status);
    }

    if (filters.region) {
      query = query.eq("region", filters.region);
    }

    if (filters.location === "client") {
      query = query.not("client_id", "is", null);
    }

    if (filters.location === "warehouse") {
      query = query.not("warehouse_id", "is", null);
    }

    if (filters.location === "unassigned") {
      query = query
        .is("client_id", null)
        .is("warehouse_id", null);
    }

    return query
      .order("name", { ascending: true })
      .order("id", { ascending: true });
  }

  const from =
    (filters.page - 1) * MACHINE_PAGE_SIZE;

  const to = from + MACHINE_PAGE_SIZE - 1;

  const result = await buildQuery().range(from, to);

  if (result.error) {
    throw new Error(
      `Unable to load machines: ${result.error.message}`,
    );
  }

  const total = result.count ?? 0;

  const totalPages = Math.max(
    1,
    Math.ceil(total / MACHINE_PAGE_SIZE),
  );

  return {
    machines: result.data ?? [],
    total,
    page: filters.page,
    pageSize: MACHINE_PAGE_SIZE,
    totalPages,
  };
}

export async function getMachineDestinations() {
  const profile = await requireInventoryManager();
  const supabase = await createClient();

  let clientsQuery = supabase
    .from("clients")
    .select("id, name, region")
    .not("region", "is", null)
    .neq("region", "")
    .order("name");

  let warehousesQuery = supabase
    .from("warehouses")
    .select("id, name, region")
    .eq("status", "active")
    .not("region", "is", null)
    .neq("region", "")
    .order("name");

  if (profile.role === "manager") {
    if (!profile.region?.trim()) {
      return {
        clients: [],
        warehouses: [],
        regions: [],
      };
    }

    clientsQuery = clientsQuery.eq(
      "region",
      profile.region,
    );

    warehousesQuery = warehousesQuery.eq(
      "region",
      profile.region,
    );
  }

  const [clientsResult, warehousesResult] =
    await Promise.all([
      clientsQuery,
      warehousesQuery,
    ]);

  if (clientsResult.error) {
    throw new Error(
      `Unable to load clients: ${clientsResult.error.message}`,
    );
  }

  if (warehousesResult.error) {
    throw new Error(
      `Unable to load warehouses: ${warehousesResult.error.message}`,
    );
  }

  const clients: MachineDestination[] =
    clientsResult.data ?? [];

  const warehouses: MachineDestination[] =
    warehousesResult.data ?? [];

  const regions = Array.from(
    new Set(
      [...clients, ...warehouses]
        .map((destination) => destination.region)
        .filter(
          (region): region is string =>
            Boolean(region?.trim()),
        ),
    ),
  ).sort();

  return {
    clients,
    warehouses,
    regions,
  };
}

export async function getMachineStatistics() {
  await requireInventoryManager();

  const supabase = await createClient();

  const [total, active, stored, maintenance] =
    await Promise.all([
      supabase
        .from("machines")
        .select("id", { count: "exact", head: true }),

      supabase
        .from("machines")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),

      supabase
        .from("machines")
        .select("id", { count: "exact", head: true })
        .eq("status", "stored"),

      supabase
        .from("machines")
        .select("id", { count: "exact", head: true })
        .eq("status", "maintenance"),
    ]);

  for (const result of [
    total,
    active,
    stored,
    maintenance,
  ]) {
    if (result.error) {
      throw new Error(
        `Unable to load machine statistics: ${result.error.message}`,
      );
    }
  }

  return {
    total: total.count ?? 0,
    active: active.count ?? 0,
    stored: stored.count ?? 0,
    maintenance: maintenance.count ?? 0,
  };
}