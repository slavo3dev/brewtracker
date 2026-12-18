import {
  WAREHOUSE_DEFAULT_RADIUS_METERS,
} from "./warehouse.constants";

import type {
  Warehouse,
  WarehouseFilters,
  WarehouseFormInput,
} from "./warehouse.types";

export function buildWarehouseSearchPattern(
  search: string,
): string {
  const escaped = search.replace(
    /[\\%_]/g,
    "\\$&",
  );

  const pattern = `%${escaped}%`;

  return `"${pattern
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')}"`;
}

export function buildWarehouseSearchParams(
  filters: WarehouseFilters,
): URLSearchParams {
  const params = new URLSearchParams();

  if (filters.search) {
    params.set("search", filters.search);
  }

  if (filters.status !== "all") {
    params.set("status", filters.status);
  }

  if (filters.region) {
    params.set("region", filters.region);
  }

  if (filters.page > 1) {
    params.set("page", String(filters.page));
  }

  return params;
}

export function formatWarehouseAddress(
  warehouse: Pick<Warehouse, "address" | "city">,
): string {
  return (
    [warehouse.address, warehouse.city]
      .filter((value) => Boolean(value?.trim()))
      .join(", ") || "—"
  );
}

export function hasWarehouseGeofence(
  warehouse: Pick<
    Warehouse,
    | "latitude"
    | "longitude"
    | "geofence_radius_meters"
  >,
): boolean {
  const {
    latitude,
    longitude,
    geofence_radius_meters: radius,
  } = warehouse;

  return (
    latitude !== null &&
    longitude !== null &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180 &&
    Number.isFinite(radius) &&
    radius > 0
  );
}

export function getWarehouseFormDefaults(
  warehouse?: Warehouse,
): WarehouseFormInput {
  const radiusMeters =
    warehouse?.geofence_radius_meters ??
    WAREHOUSE_DEFAULT_RADIUS_METERS;

  return {
    name: warehouse?.name ?? "",
    code: warehouse?.code ?? "",
    region: warehouse?.region ?? "",
    address: warehouse?.address ?? "",
    city: warehouse?.city ?? "",
    contactPerson: warehouse?.contact_person ?? "",
    contactPhone: warehouse?.contact_phone ?? "",
    notes: warehouse?.notes ?? "",

    latitude:
      warehouse?.latitude?.toString() ?? "",

    longitude:
      warehouse?.longitude?.toString() ?? "",

    geofenceRadiusFeet: String(
      radiusMeters / 0.3048,
    ),
  };
}