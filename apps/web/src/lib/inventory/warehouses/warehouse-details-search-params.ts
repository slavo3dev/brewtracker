import {
  WAREHOUSE_DETAILS_TABS,
} from "./warehouse.constants";

import {
  DEFAULT_WAREHOUSE_MOVEMENT_FILTERS,
  DEFAULT_WAREHOUSE_HISTORY_FILTERS,
  WAREHOUSE_MOVEMENT_TYPE_LABELS,
  WAREHOUSE_HISTORY_EVENT_LABELS,
} from "./warehouse-reconciliation.constants";

import type {
  WarehouseDetailsTab,
} from "./warehouse.types";

import type {
  WarehouseMovementFilters,
  WarehouseHistoryFilters,
} from "./warehouse-reconciliation.types";

export type WarehouseDetailsSearchParams = Record<
  string,
  string | string[] | undefined
>;

// ============================================================
// Common URL parameter parsing
// ============================================================

function readParam(
  value: string | string[] | undefined,
): string {
  return typeof value === "string" ? value.trim() : "";
}

function parsePage(
  value: string | string[] | undefined,
): number {
  const rawValue = readParam(value);

  if (!/^\d+$/.test(rawValue)) {
    return 1;
  }

  const page = Number(rawValue);

  return Number.isSafeInteger(page) &&
    page >= 1 &&
    page <= 2147483647
    ? page
    : 1;
}

function parseUuid(value: string): string {
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  return uuidPattern.test(value)
    ? value
    : "all";
}

function parseDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "";
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (!Number.isFinite(date.getTime())) {
    return "";
  }

  return date.toISOString().slice(0, 10) === value
    ? value
    : "";
}

// ============================================================
// Warehouse details tab
// ============================================================

export function parseWarehouseDetailsTab(
  value: string | string[] | undefined,
): WarehouseDetailsTab {
  const requestedTab = readParam(value);

  const tab = WAREHOUSE_DETAILS_TABS.find(
    (item) =>
      item.id === requestedTab &&
      item.enabled,
  );

  return tab?.id ?? "overview";
}

// ============================================================
// Movement filters
// ============================================================

export function parseWarehouseMovementFilters(
  searchParams: WarehouseDetailsSearchParams,
): WarehouseMovementFilters {
  const productId = parseUuid(
    readParam(searchParams.productId),
  );

  const requestedMovementType = readParam(
    searchParams.movementType,
  );

  const movementType = Object.prototype.hasOwnProperty.call(
    WAREHOUSE_MOVEMENT_TYPE_LABELS,
    requestedMovementType,
  )
    ? (requestedMovementType as WarehouseMovementFilters["movementType"])
    : DEFAULT_WAREHOUSE_MOVEMENT_FILTERS.movementType;

  const dateFrom = parseDate(
    readParam(searchParams.dateFrom),
  );

  const dateTo = parseDate(
    readParam(searchParams.dateTo),
  );

  const hasInvalidDateRange =
    dateFrom !== "" &&
    dateTo !== "" &&
    dateFrom > dateTo;

  return {
    productId,

    movementType,

    dateFrom: hasInvalidDateRange ? "" : dateFrom,

    dateTo: hasInvalidDateRange ? "" : dateTo,

    page: parsePage(searchParams.page),
  };
}

// ============================================================
// Warehouse audit history filters
// ============================================================

export function parseWarehouseHistoryFilters(
  searchParams: WarehouseDetailsSearchParams,
): WarehouseHistoryFilters {
  const requestedEventType = readParam(
    searchParams.eventType,
  );

  const eventType = Object.prototype.hasOwnProperty.call(
    WAREHOUSE_HISTORY_EVENT_LABELS,
    requestedEventType,
  )
    ? (requestedEventType as WarehouseHistoryFilters["eventType"])
    : DEFAULT_WAREHOUSE_HISTORY_FILTERS.eventType;

  return {
    eventType,

    page: parsePage(searchParams.page),
  };
}

// ============================================================
// Movement filter URL generation
// ============================================================

export function buildWarehouseMovementsSearchParams(
  filters: WarehouseMovementFilters,
): URLSearchParams {
  const params = new URLSearchParams();

  params.set("tab", "movements");

  if (filters.productId !== "all") {
    params.set(
      "productId",
      filters.productId,
    );
  }

  if (filters.movementType !== "all") {
    params.set(
      "movementType",
      filters.movementType,
    );
  }

  if (filters.dateFrom) {
    params.set("dateFrom", filters.dateFrom);
  }

  if (filters.dateTo) {
    params.set("dateTo", filters.dateTo);
  }

  if (filters.page > 1) {
    params.set(
      "page",
      String(filters.page),
    );
  }

  return params;
}

// ============================================================
// History filter URL generation
// ============================================================

export function buildWarehouseHistorySearchParams(
  filters: WarehouseHistoryFilters,
): URLSearchParams {
  const params = new URLSearchParams();

  params.set("tab", "history");

  if (filters.eventType !== "all") {
    params.set(
      "eventType",
      filters.eventType,
    );
  }

  if (filters.page > 1) {
    params.set(
      "page",
      String(filters.page),
    );
  }

  return params;
}