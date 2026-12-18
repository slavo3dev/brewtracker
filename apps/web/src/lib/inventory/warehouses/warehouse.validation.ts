import {
  WAREHOUSE_STATUSES,
  WAREHOUSE_DELETE_CONFIRMATION,
  WAREHOUSE_REASON_MAX_LENGTH,
  WAREHOUSE_NAME_MAX_LENGTH,
  WAREHOUSE_CODE_MAX_LENGTH,
  WAREHOUSE_REGION_MAX_LENGTH,
  WAREHOUSE_SEARCH_MAX_LENGTH,
} from "./warehouse.constants";

import type {
  WarehouseFilters,
  WarehouseStatus,
  WarehouseFormInput,
  UpdateWarehouseInput,
  WarehouseOperation,
} from "./warehouse.types";

type SearchParams = Record<
  string,
  string | string[] | undefined
>;

function getParam(
  params: SearchParams,
  key: string,
): string {
  const value = params[key];

  return typeof value === "string" ? value : "";
}

export function parseWarehouseFilters(
  params: SearchParams,
): WarehouseFilters {
  const status = getParam(params, "status");
  const page = Number(getParam(params, "page"));

  return {
    search: getParam(params, "search")
      .trim()
      .slice(0, WAREHOUSE_SEARCH_MAX_LENGTH),

    status: WAREHOUSE_STATUSES.includes(
      status as WarehouseStatus,
    )
      ? (status as WarehouseStatus)
      : "all",

    region: getParam(params, "region")
      .trim()
      .slice(0, WAREHOUSE_REGION_MAX_LENGTH),

    page:
      Number.isSafeInteger(page) && page > 0
        ? Math.min(page, 100000)
        : 1,
  };
}

export function isUuid(value: string): boolean {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

function validateText(
  value: string,
  label: string,
  maxLength: number,
  required = false,
): string {
  if (typeof value !== "string") {
    throw new Error(`Invalid ${label.toLowerCase()}.`);
  }

  const normalized = value.trim();

  if (required && !normalized) {
    throw new Error(`${label} is required.`);
  }

  if (normalized.length > maxLength) {
    throw new Error(
      `${label} must not exceed ${maxLength} characters.`,
    );
  }

  return normalized;
}

function parseOptionalCoordinate(
  value: string,
  label: string,
  minimum: number,
  maximum: number,
): number | null {
  if (typeof value !== "string") {
    throw new Error(`Invalid ${label.toLowerCase()}.`);
  }

  const normalized = value.trim();

  if (!normalized) {
    return null;
  }

  const coordinate = Number(normalized);

  if (
    !Number.isFinite(coordinate) ||
    coordinate < minimum ||
    coordinate > maximum
  ) {
    throw new Error(
      `${label} must be between ${minimum} and ${maximum}.`,
    );
  }

  return coordinate;
}

export function validateWarehouseMetadata(
  input: WarehouseFormInput,
) {
  const name = validateText(
    input.name,
    "Warehouse name",
    WAREHOUSE_NAME_MAX_LENGTH,
    true,
  );

  const code = validateText(
    input.code,
    "Warehouse code",
    WAREHOUSE_CODE_MAX_LENGTH,
    true,
  ).toUpperCase();

  if (code.length > WAREHOUSE_CODE_MAX_LENGTH) {
    throw new Error(
      `Warehouse code must not exceed ${WAREHOUSE_CODE_MAX_LENGTH} characters.`,
    );
  }

  const region = validateText(
    input.region,
    "Region",
    WAREHOUSE_REGION_MAX_LENGTH,
    true,
  );

  const address = validateText(
    input.address,
    "Address",
    300,
  );

  const city = validateText(
    input.city,
    "City",
    100,
  );

  const contactPerson = validateText(
    input.contactPerson,
    "Contact person",
    200,
  );

  const contactPhone = validateText(
    input.contactPhone,
    "Contact phone",
    100,
  );

  const notes = validateText(
    input.notes,
    "Notes",
    2000,
  );

  const latitude = parseOptionalCoordinate(
    input.latitude,
    "Latitude",
    -90,
    90,
  );

  const longitude = parseOptionalCoordinate(
    input.longitude,
    "Longitude",
    -180,
    180,
  );

  if (
    (latitude === null) !== (longitude === null)
  ) {
    throw new Error(
      "Latitude and longitude must be provided together.",
    );
  }

  if (
    typeof input.geofenceRadiusFeet !== "string" ||
    !input.geofenceRadiusFeet.trim()
  ) {
    throw new Error(
      "Geofence radius is required.",
    );
  }

  const radiusFeet = Number(
    input.geofenceRadiusFeet,
  );

  if (
    !Number.isFinite(radiusFeet) ||
    radiusFeet <= 0
  ) {
    throw new Error(
      "Geofence radius must be greater than zero.",
    );
  }

  const geofenceRadiusMeters =
    radiusFeet * 0.3048;

  if (
    !Number.isFinite(geofenceRadiusMeters) ||
    geofenceRadiusMeters <= 0
  ) {
    throw new Error("Invalid geofence radius.");
  }

  return {
    name,
    code,
    region,
    address: address || null,
    city: city || null,
    contactPerson: contactPerson || null,
    contactPhone: contactPhone || null,
    notes: notes || null,
    latitude,
    longitude,
    geofenceRadiusMeters,
  };
}

export function validateCreateWarehouse(
  input: WarehouseFormInput,
) {
  return validateWarehouseMetadata(input);
}

export function validateUpdateWarehouse(
  input: UpdateWarehouseInput,
) {
  if (!isUuid(input.warehouseId)) {
    throw new Error(
      "Invalid warehouse identifier.",
    );
  }

  return {
    ...validateWarehouseMetadata(input),
    warehouseId: input.warehouseId,
  };
}

function validateWarehouseReason(
  reason: string,
): string {
  return validateText(
    reason,
    "Reason",
    WAREHOUSE_REASON_MAX_LENGTH,
    true,
  );
}

export function validateWarehouseOperation(
  input: WarehouseOperation,
): WarehouseOperation {
  if (!input || typeof input !== "object") {
    throw new Error(
      "Invalid warehouse operation.",
    );
  }

  if (!isUuid(input.warehouseId)) {
    throw new Error(
      "Invalid warehouse identifier.",
    );
  }

  switch (input.type) {
    case "archive": {
      if (
        input.confirmPhysicalStockEmpty !== true
      ) {
        throw new Error(
          "Confirm that the warehouse has no remaining physical stock.",
        );
      }

      return {
        ...input,
        reason: validateWarehouseReason(
          input.reason,
        ),
      };
    }

    case "restore":
      return {
        ...input,
        reason: validateWarehouseReason(
          input.reason,
        ),
      };

    case "delete": {
      if (
        input.confirmation !==
        WAREHOUSE_DELETE_CONFIRMATION
      ) {
        throw new Error(
          "Type DELETE to confirm permanent deletion.",
        );
      }

      return {
        ...input,
        reason: validateWarehouseReason(
          input.reason,
        ),
      };
    }

    default:
      throw new Error(
        "Unsupported warehouse operation.",
      );
  }
}