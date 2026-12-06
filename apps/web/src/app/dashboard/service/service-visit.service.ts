import { createClient } from "@/lib/supabase/server";

import type {
  MachineServiceOutcome,
  ServiceVisitListItem,
} from "./service-visit.types";

import type {
  CompletedVisitHistoryFilters,
  CompletedVisitHistoryResult,
} from "./service-visit-history.types";

type StopRow = {
  id: string;
  route_id: string;
  client_id: string;
  machine_id: string | null;
  status: ServiceVisitListItem["status"];
  arrived_at: string | null;
  completed_at: string | null;
  stop_machines: Array<{
    machine_id: string;
    sequence_number: number;
  }> | null;
};

type RouteRow = {
  id: string;
  driver_id: string | null;
};

type ClientRow = {
  id: string;
  name: string;
};

type MachineRow = {
  id: string;
  name: string | null;
  serial_number: string | null;
};

type ConfirmationRow = {
  stop_id: string;
  machine_id: string;
  source_visit_id: string;
  outcome: string;
  reason: string | null;
  confirmed_at: string;
};

type MeterReadingRow = {
  machine_id: string;
  service_stop_id: string | null;
  source_visit_id: string;
  reading: number;
  archive_total: number;
  recorded_at: string;
};

type ServicePhotoRow = {
  id: string;
  machine_id: string;
  stop_id: string;
  source_visit_id: string;
  kind: "exterior" | "interior_hopper" | "completed_machine";
  stage: "before" | "after" | "signature";
  storage_path: string;
  captured_at: string;
};

type SignatureRow = {
  id: string;
  source_visit_id: string;
  stop_id: string;
  client_id: string;
  machine_id: string | null;
  storage_path: string;
  signed_at: string;
};

const SERVICE_OUTCOMES = new Set<string>([
  "refilled",
  "not_needed",
  "unable_to_refill",
]);
const SERVICE_VISIT_PHOTOS_BUCKET = "service-visit-photos";
const PHOTO_URL_EXPIRY_SECONDS = 60 * 10;
const SERVICE_VISIT_SIGNATURES_BUCKET = "service-visit-signatures";

async function createServicePhotoSignedUrls(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storagePaths: string[],
): Promise<Map<string, string | null>> {
  const uniquePaths = unique(storagePaths);

  if (uniquePaths.length === 0) {
    return new Map();
  }

  const normalizedPaths = uniquePaths.map((path) => ({
    original: path,
    normalized: path.replace(/%3A/gi, ":"),
  }));

  const { data, error } = await supabase.storage
    .from(SERVICE_VISIT_PHOTOS_BUCKET)
    .createSignedUrls(
      normalizedPaths.map((item) => item.normalized),
      PHOTO_URL_EXPIRY_SECONDS,
    );

  if (error) {
    console.warn("Unable to create service photo signed URLs:", {
      error: error.message,
    });

    return new Map();
  }

  const signedUrls = new Map<string, string | null>();

  normalizedPaths.forEach((item, index) => {
    const result = data[index];

    signedUrls.set(
      item.original,
      result?.error ? null : (result?.signedUrl ?? null),
    );
  });

  return signedUrls;
}

async function createSignatureSignedUrls(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storagePaths: string[],
): Promise<Map<string, string | null>> {
  const uniquePaths = unique(storagePaths);

  if (uniquePaths.length === 0) {
    return new Map();
  }

  const { data, error } = await supabase.storage
    .from(SERVICE_VISIT_SIGNATURES_BUCKET)
    .createSignedUrls(uniquePaths, PHOTO_URL_EXPIRY_SECONDS);

  if (error) {
    console.warn("Unable to create signature signed URLs:", {
      error: error.message,
    });

    return new Map();
  }

  for (const result of data ?? []) {
    if (result.error) {
      console.warn("Unable to sign service visit signature:", {
        path: result.path,
        error: result.error,
      });
    }
  }

  return new Map(
    data.map((result) => [result.path ?? "", result.signedUrl ?? null]),
  );
}

function isServiceOutcome(value: string): value is MachineServiceOutcome {
  return SERVICE_OUTCOMES.has(value);
}

type UserRow = {
  id: string;
  full_name: string;
};

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/**
 * Machine ids serviced at a stop, in service order.
 *
 * INV-V3-05 stops keep their machines only in stop_machines
 * (stops.machine_id is NULL). Older single-machine stops have no
 * stop_machines rows and fall back to the legacy column — the same
 * rule the mobile app uses when building a visit.
 */
export function getVisitMachineIds(
  stop: Pick<StopRow, "machine_id" | "stop_machines">,
): string[] {
  const assignments = stop.stop_machines ?? [];

  if (assignments.length > 0) {
    return [...assignments]
      .sort((a, b) => a.sequence_number - b.sequence_number)
      .map((assignment) => assignment.machine_id);
  }

  return stop.machine_id ? [stop.machine_id] : [];
}

export async function loadServiceVisits(): Promise<ServiceVisitListItem[]> {
  const supabase = await createClient();

  /*
   * A service visit is represented by its route stop.
   *
   * Only stops where the driver has actually arrived are
   * relevant to the Service Visits dashboard.
   *
   * arrived_at is the authoritative beginning of time
   * spent at the client location.
   *
   * completed_at is the authoritative end.
   */
  const { data: stopsData, error: stopsError } = await supabase
    .from("stops")
    .select(
      `
        id,
        route_id,
        client_id,
        machine_id,
        status,
        arrived_at,
        completed_at,
        stop_machines (
          machine_id,
          sequence_number
        )
      `,
    )
    .not("arrived_at", "is", null)
    .order("arrived_at", {
      ascending: false,
    })
    .limit(20);

  if (stopsError) {
    throw new Error(`Unable to load service visits: ${stopsError.message}`);
  }

  if (!stopsData?.length) {
    return [];
  }

  return enrichServiceVisits(supabase, stopsData as StopRow[]);
}

async function enrichServiceVisits(
  supabase: Awaited<ReturnType<typeof createClient>>,
  stops: StopRow[],
): Promise<ServiceVisitListItem[]> {
  if (stops.length === 0) {
    return [];
  }

  const routeIds = unique(stops.map((stop) => stop.route_id));

  const clientIds = unique(stops.map((stop) => stop.client_id));

  const machineIds = unique(stops.flatMap(getVisitMachineIds));

  /*
   * Load route, client and machine relationships.
   *
   * We intentionally use the authenticated Supabase client
   * so existing RLS remains authoritative.
   */
  const [routesResult, clientsResult, machinesResult] = await Promise.all([
    supabase.from("routes").select("id, driver_id").in("id", routeIds),

    supabase.from("clients").select("id, name").in("id", clientIds),

    machineIds.length
      ? supabase
          .from("machines")
          .select("id, name, serial_number")
          .in("id", machineIds)
      : Promise.resolve({
          data: [] as MachineRow[],
          error: null,
        }),
  ]);

  if (routesResult.error) {
    throw new Error(
      `Unable to load service visit routes: ${routesResult.error.message}`,
    );
  }

  if (clientsResult.error) {
    throw new Error(
      `Unable to load service visit clients: ${clientsResult.error.message}`,
    );
  }

  if (machinesResult.error) {
    throw new Error(
      `Unable to load service visit machines: ${machinesResult.error.message}`,
    );
  }

  const routes = routesResult.data as RouteRow[];
  const clients = clientsResult.data as ClientRow[];
  const machines = machinesResult.data as MachineRow[];

  const routesById = new Map<string, RouteRow>(
    routes.map((route) => [route.id, route]),
  );

  const clientsById = new Map<string, ClientRow>(
    clients.map((client) => [client.id, client]),
  );

  const machinesById = new Map<string, MachineRow>(
    machines.map((machine) => [machine.id, machine]),
  );

  const stopIds = stops.map((stop) => stop.id);

  const { data: signaturesData, error: signaturesError } = await supabase
    .from("service_visit_signatures")
    .select(
      "id, source_visit_id, stop_id, client_id, machine_id, storage_path, signed_at",
    )
    .in("stop_id", stopIds)
    .is("machine_id", null);

  if (signaturesError) {
    throw new Error(
      `Unable to load service visit signatures: ${signaturesError.message}`,
    );
  }

  const signaturesByStop = new Map<string, SignatureRow>();

  for (const signature of (signaturesData ?? []) as SignatureRow[]) {
    const existing = signaturesByStop.get(signature.stop_id);

    if (!existing || signature.signed_at > existing.signed_at) {
      signaturesByStop.set(signature.stop_id, signature);
    }
  }

  const signedSignatureUrls = await createSignatureSignedUrls(
    supabase,
    [...signaturesByStop.values()].map((signature) => signature.storage_path),
  );

  const { data: confirmationsData, error: confirmationsError } = await supabase
    .from("machine_service_confirmations")
    .select(
      "stop_id, machine_id, source_visit_id, outcome, reason, confirmed_at",
    )
    .in("stop_id", stopIds);

  if (confirmationsError) {
    throw new Error(
      `Unable to load machine service confirmations: ${confirmationsError.message}`,
    );
  }

  const confirmationsByStopAndMachine = new Map<string, ConfirmationRow>();

  for (const confirmation of (confirmationsData ?? []) as ConfirmationRow[]) {
    if (!isServiceOutcome(confirmation.outcome)) {
      console.warn("Ignoring unknown machine service outcome", {
        confirmation,
      });
      continue;
    }

    const key = `${confirmation.stop_id}:${confirmation.machine_id}`;

    const existing = confirmationsByStopAndMachine.get(key);

    if (!existing || confirmation.confirmed_at > existing.confirmed_at) {
      confirmationsByStopAndMachine.set(key, confirmation);
    }
  }

  const [meterResult, photosResult] = await Promise.all([
    supabase
      .from("machine_meter_readings")
      .select(
        "machine_id, service_stop_id, source_visit_id, reading, archive_total, recorded_at",
      )
      .in("service_stop_id", stopIds),

    supabase
      .from("service_visit_photos")
      .select(
        "id, machine_id, stop_id, source_visit_id, kind, stage, storage_path, captured_at",
      )
      .in("stop_id", stopIds),
  ]);

  if (meterResult.error) {
    throw new Error(
      `Unable to load machine meter readings: ${meterResult.error.message}`,
    );
  }

  if (photosResult.error) {
    throw new Error(
      `Unable to load service visit photos: ${photosResult.error.message}`,
    );
  }

  const readingsByStopAndMachine = new Map<string, MeterReadingRow>();

  for (const reading of (meterResult.data ?? []) as MeterReadingRow[]) {
    if (!reading.service_stop_id) continue;

    const key = `${reading.service_stop_id}:${reading.machine_id}`;
    const existing = readingsByStopAndMachine.get(key);

    if (!existing || reading.recorded_at > existing.recorded_at) {
      readingsByStopAndMachine.set(key, reading);
    }
  }

  const photosByStopAndMachine = new Map<string, ServicePhotoRow[]>();

  for (const photo of (photosResult.data ?? []) as ServicePhotoRow[]) {
    if (photo.stage === "signature") continue;

    const key = `${photo.stop_id}:${photo.machine_id}`;
    const existing = photosByStopAndMachine.get(key) ?? [];

    existing.push(photo);
    photosByStopAndMachine.set(key, existing);
  }

  for (const photos of photosByStopAndMachine.values()) {
    photos.sort((a, b) => a.captured_at.localeCompare(b.captured_at));
  }

  const photoStoragePaths = [...photosByStopAndMachine.values()].flatMap(
    (photos) => photos.map((photo) => photo.storage_path),
  );

  const signedPhotoUrls = await createServicePhotoSignedUrls(
    supabase,
    photoStoragePaths,
  );

  /*
   * We need the route driver to display who performed
   * the service visit.
   */
  const driverIds = unique(
    routes.flatMap((route) => (route.driver_id ? [route.driver_id] : [])),
  );

  const { data: driversData, error: driversError } = driverIds.length
    ? await supabase.from("users").select("id, full_name").in("id", driverIds)
    : {
        data: [] as UserRow[],
        error: null,
      };

  if (driversError) {
    throw new Error(
      `Unable to load service visit drivers: ${driversError.message}`,
    );
  }

  const drivers = driversData as UserRow[];

  const driversById = new Map<string, UserRow>(
    drivers.map((driver) => [driver.id, driver]),
  );

  /*
   * RLS may make one of the related rows inaccessible.
   *
   * As with technical tickets, skip an incomplete visit
   * instead of crashing the entire Service dashboard.
   */
  const visibleVisits = stops.filter((stop) => {
    const route = routesById.get(stop.route_id);
    const client = clientsById.get(stop.client_id);

    if (!route) {
      console.warn(
        "Skipping service visit with inaccessible or missing route:",
        {
          stopId: stop.id,
          routeId: stop.route_id,
        },
      );

      return false;
    }

    if (!client) {
      console.warn(
        "Skipping service visit with inaccessible or missing client:",
        {
          stopId: stop.id,
          clientId: stop.client_id,
        },
      );

      return false;
    }

    return true;
  });

  return visibleVisits.map((stop): ServiceVisitListItem => {
    const route = routesById.get(stop.route_id)!;
    const client = clientsById.get(stop.client_id)!;
    const driver = route.driver_id
      ? driversById.get(route.driver_id)
      : undefined;
    const signature = signaturesByStop.get(stop.id);

    const machines = getVisitMachineIds(stop).flatMap((machineId) => {
      const machine = machinesById.get(machineId);
      return machine ? [machine] : [];
    });

    return {
      id: stop.id,

      status: stop.status,

      arrivedAt: stop.arrived_at,

      completedAt: stop.completed_at,

      signature: signature
        ? {
            id: signature.id,
            signedAt: signature.signed_at,
            storagePath: signature.storage_path,
            signedUrl: signedSignatureUrls.get(signature.storage_path) ?? null,
          }
        : null,

      client: {
        id: client.id,
        name: client.name,
      },

      machines: machines.map((machine) => {
        const key = `${stop.id}:${machine.id}`;

        const confirmation = confirmationsByStopAndMachine.get(key);
        const reading = readingsByStopAndMachine.get(key);
        const photos = photosByStopAndMachine.get(key) ?? [];

        return {
          id: machine.id,
          name: machine.name,
          serialNumber: machine.serial_number,

          confirmation:
            confirmation && isServiceOutcome(confirmation.outcome)
              ? {
                  outcome: confirmation.outcome,
                  reason: confirmation.reason,
                  confirmedAt: confirmation.confirmed_at,
                }
              : null,

          drinkCount: reading
            ? {
                reading: reading.reading,
                archiveTotal: reading.archive_total,
                recordedAt: reading.recorded_at,
              }
            : null,

          photos: photos
            .filter(
              (
                photo,
              ): photo is ServicePhotoRow & {
                stage: "before" | "after";
              } => photo.stage === "before" || photo.stage === "after",
            )
            .map((photo) => ({
              id: photo.id,
              kind: photo.kind,
              stage: photo.stage,
              storagePath: photo.storage_path,
              capturedAt: photo.captured_at,
              signedUrl: signedPhotoUrls.get(photo.storage_path) ?? null,
            })),
        };
      }),

      driver: {
        id: driver?.id ?? route.driver_id ?? "",
        fullName: driver?.full_name ?? "Unassigned driver",
      },
    };
  });
}

export async function loadCompletedServiceVisits(
  filters: CompletedVisitHistoryFilters,
): Promise<CompletedVisitHistoryResult> {
  const supabase = await createClient();

  const page = Math.max(1, Math.trunc(filters.page) || 1);

  const pageSize = Math.min(
    100,
    Math.max(1, Math.trunc(filters.pageSize) || 20),
  );

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("stops")
    .select(
      `
        id,
        route_id,
        client_id,
        machine_id,
        status,
        arrived_at,
        completed_at,
        stop_machines (
          machine_id,
          sequence_number
        ),
        routes!inner (
          driver_id
        )
      `,
      { count: "exact" },
    )
    .eq("status", "completed")
    .not("completed_at", "is", null);

  if (filters.clientId) {
    query = query.eq("client_id", filters.clientId);
  }

  if (filters.driverId) {
    query = query.eq("routes.driver_id", filters.driverId);
  }

  if (filters.dateFrom) {
    query = query.gte("completed_at", `${filters.dateFrom}T00:00:00Z`);
  }

  if (filters.dateTo) {
    const nextDay = new Date(`${filters.dateTo}T00:00:00Z`);

    nextDay.setUTCDate(nextDay.getUTCDate() + 1);

    query = query.lt("completed_at", nextDay.toISOString());
  }

  const { data, error, count } = await query
    .order("completed_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(
      `Unable to load completed service history: ${error.message}`,
    );
  }

  const stops = (data ?? []) as StopRow[];

  const visits = await enrichServiceVisits(supabase, stops);

  return {
    visits,
    total: count ?? 0,
    page,
    pageSize,
  };
}
