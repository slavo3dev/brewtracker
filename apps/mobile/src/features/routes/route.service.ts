import type { Database } from "@brewtracker/types";

import { supabase } from "../../lib/supabase";
import {
  readTodayRouteSnapshot,
  saveTodayRouteSnapshot,
} from "./route-cache.service";
import type {
  RouteDataSource,
  TodayRoute,
  TodayRouteSnapshot,
  TodayRouteStop,
} from "./route.types";
import type { SupabaseClient } from "@supabase/supabase-js";

type RouteRow = Pick<
  Database["public"]["Tables"]["routes"]["Row"],
  "id" | "warehouse_id" | "route_date" | "status" | "notes" | "created_at"
>;

type WarehouseRow = Pick<
  Database["public"]["Tables"]["warehouses"]["Row"],
  "id" | "name" | "address" | "city"
>;

type StopRow = Pick<
  Database["public"]["Tables"]["stops"]["Row"],
  | "id"
  | "client_id"
  | "machine_id"
  | "sequence_number"
  | "status"
  | "scheduled_start_at"
  | "scheduled_end_at"
  | "arrived_at"
  | "completed_at"
  | "skipped_reason"
  | "notes"
  | "drink_count_required"
>;

type ClientRow = Pick<
  Database["public"]["Tables"]["clients"]["Row"],
  | "id"
  | "name"
  | "address"
  | "city"
  | "latitude"
  | "longitude"
  | "geofence_radius_meters"
>;

type MachineRow = Pick<
  Database["public"]["Tables"]["machines"]["Row"],
  | "id"
  | "name"
  | "model"
  | "serial_number"
  | "qr_code"
  | "status"
  | "installed_at"
  | "last_service_at"
>;

// Temporary until Supabase database types are regenerated.
type StopMachineRow = {
  stop_id: string;
  machine_id: string;
  sequence_number: number;
  drink_count_required: boolean;
};

type DatabaseWithStopMachines = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      stop_machines: {
        Row: StopMachineRow;
        Insert: StopMachineRow;
        Update: Partial<StopMachineRow>;
        Relationships: [];
      };
    };
  };
};

const multiMachineSupabase =
  supabase as unknown as SupabaseClient<DatabaseWithStopMachines>;

export type LoadTodayRouteResult = {
  routes: TodayRoute[];
  source: RouteDataSource;
  syncedAt: string | null;
  warningMessage: string | null;
};

export function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

async function requireAuthenticatedUserId(): Promise<string> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new Error(`Unable to read your session: ${error.message}`);
  }

  const userId = session?.user.id;

  if (!userId) {
    throw new Error("You must be signed in to load today's route.");
  }

  return userId;
}

async function fetchTodayRouteRows(
  userId: string,
  routeDate: string,
): Promise<RouteRow[]> {
  const { data, error } = await supabase
    .from("routes")
    .select("id, warehouse_id, route_date, status, notes, created_at")
    .eq("driver_id", userId)
    .eq("route_date", routeDate)
    .in("status", ["draft", "scheduled", "in_progress", "completed"])
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Unable to load today's routes: ${error.message}`);
  }

  return data ?? [];
}

async function fetchWarehouse(
  warehouseId: string | null,
): Promise<WarehouseRow | null> {
  if (!warehouseId) {
    return null;
  }

  const { data, error } = await supabase
    .from("warehouses")
    .select("id, name, address, city")
    .eq("id", warehouseId)
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to load the route warehouse: ${error.message}`);
  }

  return data;
}

async function fetchRouteStops(routeId: string): Promise<StopRow[]> {
  const { data, error } = await supabase
    .from("stops")
    .select(
      `
      id,
      client_id,
      machine_id,
      sequence_number,
      status,
      scheduled_start_at,
      scheduled_end_at,
      arrived_at,
      completed_at,
      skipped_reason,
      notes,
      drink_count_required
    `,
    )
    .eq("route_id", routeId)
    .order("sequence_number", { ascending: true });

  if (error) {
    throw new Error(`Unable to load route stops: ${error.message}`);
  }

  return data;
}

async function fetchStopMachines(stopIds: string[]): Promise<StopMachineRow[]> {
  if (stopIds.length === 0) {
    return [];
  }

  const { data, error } = await multiMachineSupabase
    .from("stop_machines")
    .select("stop_id, machine_id, sequence_number, drink_count_required")
    .in("stop_id", stopIds)
    .order("sequence_number", { ascending: true });

  if (error) {
    throw new Error(`Unable to load assigned stop machines: ${error.message}`);
  }

  return data ?? [];
}

function hasRemainingWork(stops: StopRow[]): boolean {
  return stops.some(
    (stop) => stop.status !== "completed" && stop.status !== "skipped",
  );
}

async function selectTodayRoute(
  userId: string,
  routeDate: string,
): Promise<{
  routeRow: RouteRow;
  stops: StopRow[];
} | null> {
  const routeRows = await fetchTodayRouteRows(userId, routeDate);

  if (routeRows.length === 0) {
    return null;
  }

  let fallback: {
    routeRow: RouteRow;
    stops: StopRow[];
  } | null = null;

  for (const routeRow of routeRows) {
    const stops = await fetchRouteStops(routeRow.id);

    if (!fallback && stops.length > 0) {
      fallback = {
        routeRow,
        stops,
      };
    }

    if (hasRemainingWork(stops)) {
      return {
        routeRow,
        stops,
      };
    }
  }

  if (fallback) {
    return fallback;
  }

  // All today's candidate routes are empty.
  // Keep the existing newest-route behavior as the final fallback.
  return {
    routeRow: routeRows[0],
    stops: [],
  };
}

async function fetchClients(clientIds: string[]): Promise<ClientRow[]> {
  if (clientIds.length === 0) {
    return [];
  }

  const { data, error } = await supabase
    .from("clients")
    .select(
      `
      id,
      name,
      address,
      city,
      latitude,
      longitude,
      geofence_radius_meters
    `,
    )
    .in("id", clientIds);

  if (error) {
    throw new Error(`Unable to load route clients: ${error.message}`);
  }

  return data;
}

async function fetchMachines(machineIds: string[]): Promise<MachineRow[]> {
  if (machineIds.length === 0) {
    return [];
  }

  const { data, error } = await supabase
    .from("machines")
    .select(
      "id, name, model, serial_number, qr_code, status, installed_at, last_service_at",
    )
    .in("id", machineIds);

  if (error) {
    throw new Error(`Unable to load route machines: ${error.message}`);
  }

  return data;
}

function removeDuplicates(values: string[]): string[] {
  return [...new Set(values)];
}

function buildTodayRouteStops(
  stops: StopRow[],
  clients: ClientRow[],
  machines: MachineRow[],
  stopMachines: StopMachineRow[],
): TodayRouteStop[] {
  const clientsById = new Map(clients.map((client) => [client.id, client]));

  const machinesById = new Map(
    machines.map((machine) => [machine.id, machine]),
  );

  const assignmentsByStopId = new Map<string, StopMachineRow[]>();

  for (const assignment of stopMachines) {
    const existing = assignmentsByStopId.get(assignment.stop_id) ?? [];
    existing.push(assignment);
    assignmentsByStopId.set(assignment.stop_id, existing);
  }

  return stops.flatMap((stop) => {
    const client = clientsById.get(stop.client_id);

    if (!client) {
      console.warn("Skipping route stop with inaccessible client:", {
        stopId: stop.id,
        clientId: stop.client_id,
      });

      return [];
    }

    const machine = stop.machine_id
      ? (machinesById.get(stop.machine_id) ?? null)
      : null;

    const assignments = assignmentsByStopId.get(stop.id) ?? [];

    const assignedMachines = assignments.map((assignment) => {
      const assignedMachine = machinesById.get(assignment.machine_id);

      if (!assignedMachine) {
        throw new Error(
          `Unable to resolve assigned machine ${assignment.machine_id} for stop ${stop.id}.`,
        );
      }

      return {
        machineId: assignment.machine_id,
        sequenceNumber: assignment.sequence_number,
        drinkCountRequired: assignment.drink_count_required,
        machine: {
          id: assignedMachine.id,
          name: assignedMachine.name,
          model: assignedMachine.model,
          serialNumber: assignedMachine.serial_number,
          qrCode: assignedMachine.qr_code,
          status: assignedMachine.status,
          installedAt: assignedMachine.installed_at,
          lastServiceAt: assignedMachine.last_service_at,
        },
      };
    });

    const normalizedMachines =
      assignedMachines.length > 0
        ? assignedMachines
        : machine
          ? [
              {
                machineId: machine.id,
                sequenceNumber: 1,
                drinkCountRequired: stop.drink_count_required,
                machine: {
                  id: machine.id,
                  name: machine.name,
                  model: machine.model,
                  serialNumber: machine.serial_number,
                  qrCode: machine.qr_code,
                  status: machine.status,
                  installedAt: machine.installed_at,
                  lastServiceAt: machine.last_service_at,
                },
              },
            ]
          : [];

    const routeStop: TodayRouteStop = {
      id: stop.id,
      clientId: stop.client_id,
      machineId: stop.machine_id,
      machines: normalizedMachines,
      sequenceNumber: stop.sequence_number,
      status: stop.status,
      scheduledStartAt: stop.scheduled_start_at,
      scheduledEndAt: stop.scheduled_end_at,
      arrivedAt: stop.arrived_at,
      completedAt: stop.completed_at,
      skippedReason: stop.skipped_reason,
      notes: stop.notes,
      drinkCountRequired: stop.drink_count_required,

      client: {
        id: client.id,
        name: client.name,
        address: client.address,
        city: client.city,
        latitude: client.latitude,
        longitude: client.longitude,
        geofenceRadiusMeters: client.geofence_radius_meters,
      },

      machine: machine
        ? {
            id: machine.id,
            name: machine.name,
            model: machine.model,
            serialNumber: machine.serial_number,
            qrCode: machine.qr_code,
            status: machine.status,
            installedAt: machine.installed_at,
            lastServiceAt: machine.last_service_at,
          }
        : null,
    };

    return [routeStop];
  });
}

async function fetchTodayRouteFromNetwork(
  userId: string,
  routeDate: string,
): Promise<TodayRouteSnapshot> {
  const routeRows = await fetchTodayRouteRows(userId, routeDate);

  const routeStops = await Promise.all(
    routeRows.map(async (routeRow) => ({
      routeRow,
      stops: await fetchRouteStops(routeRow.id),
    })),
  );

  const allStops = routeStops.flatMap(({ stops }) => stops);

  const clientIds = removeDuplicates(allStops.map((stop) => stop.client_id));

  const stopMachines = await fetchStopMachines(allStops.map((stop) => stop.id));

  const machineIds = removeDuplicates([
    ...allStops.flatMap((stop) => (stop.machine_id ? [stop.machine_id] : [])),
    ...stopMachines.map((assignment) => assignment.machine_id),
  ]);

  const warehouseIds = removeDuplicates(
    routeRows.flatMap((route) =>
      route.warehouse_id ? [route.warehouse_id] : [],
    ),
  );

  const [clients, machines, warehouses] = await Promise.all([
    fetchClients(clientIds),
    fetchMachines(machineIds),
    Promise.all(warehouseIds.map((warehouseId) => fetchWarehouse(warehouseId))),
  ]);

  const warehouseById = new Map(
    warehouses
      .filter((warehouse): warehouse is WarehouseRow => warehouse !== null)
      .map((warehouse) => [warehouse.id, warehouse]),
  );

  const routes: TodayRoute[] = routeStops.map(({ routeRow, stops }) => ({
    id: routeRow.id,
    routeDate: routeRow.route_date,
    status: routeRow.status,
    notes: routeRow.notes,
    warehouse: routeRow.warehouse_id
      ? (warehouseById.get(routeRow.warehouse_id) ?? null)
      : null,
    stops: buildTodayRouteStops(
      stops,
      clients,
      machines,
      stopMachines.filter((assignment) =>
        stops.some((stop) => stop.id === assignment.stop_id),
      ),
    ),
  }));

  const snapshot: TodayRouteSnapshot = {
    userId,
    routeDate,
    routes,
    syncedAt: new Date().toISOString(),
  };

  await saveTodayRouteSnapshot(snapshot);

  return snapshot;
}

async function loadRouteWithCacheFallback(
  userId: string,
  routeDate: string,
): Promise<LoadTodayRouteResult> {
  try {
    const snapshot = await fetchTodayRouteFromNetwork(userId, routeDate);

    return {
      routes: snapshot.routes,
      source: "network",
      syncedAt: snapshot.syncedAt,
      warningMessage: null,
    };
  } catch (networkError) {
    console.warn(
      "Unable to fetch today's route; attempting cached fallback:",
      networkError,
    );

    const cachedSnapshot = await readTodayRouteSnapshot(userId, routeDate);

    if (!cachedSnapshot) {
      throw networkError;
    }

    return {
      routes: cachedSnapshot.routes,
      source: "cache",
      syncedAt: cachedSnapshot.syncedAt,
      warningMessage:
        "You're offline. Showing the last saved version of today's routes.",
    };
  }
}

export async function loadTodayRoute(): Promise<LoadTodayRouteResult> {
  const userId = await requireAuthenticatedUserId();
  const routeDate = getLocalDateString();

  return loadRouteWithCacheFallback(userId, routeDate);
}

export async function refreshTodayRoute(): Promise<LoadTodayRouteResult> {
  const userId = await requireAuthenticatedUserId();
  const routeDate = getLocalDateString();

  return loadRouteWithCacheFallback(userId, routeDate);
}

export async function assertStopCanStartService(stopId: string): Promise<void> {
  const { data, error } = await supabase
    .from("stops")
    .select("status")
    .eq("id", stopId)
    .single();

  if (error) {
    throw new Error(`Unable to verify service stop status: ${error.message}`);
  }

  if (data.status === "in_progress") {
    throw new Error(
      "This service stop is already in progress. Restore the existing visit instead of starting a new one.",
    );
  }

  if (data.status === "completed") {
    throw new Error("This service stop has already been completed.");
  }

  if (data.status === "skipped") {
    throw new Error(
      "This service stop has been skipped and cannot be started.",
    );
  }
}
